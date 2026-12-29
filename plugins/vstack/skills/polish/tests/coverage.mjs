#!/usr/bin/env node
/* The gate every host's Polish audit passes before its report opens. */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { checksIn } from '../assets/coverage.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SCRIPT = path.join(HERE, '../assets/coverage.mjs')
const lenses = checksIn(fs.readFileSync(path.join(HERE, '../lenses.md'), 'utf8'))
const workflow = checksIn(fs.readFileSync(path.join(HERE, '../../../experimental/polish-indepth/SKILL.md'), 'utf8'))

const inFamily = (...prefixes) => lenses.map(check => check.id).filter(id => prefixes.includes(id.replace(/\d+/, '')))
for (const prefix of ['C', 'CW', 'CA', 'CX', 'R', 'RW', 'RA', 'F']) assert.ok(inFamily(prefix).length, `lenses.md defines ${prefix} checks`)
assert.equal(workflow.length, 7)
assert.throws(() => checksIn('- **ZZ1 · Mystery.** Text.'), /unknown prefix/)

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vstack-coverage-'))
const base = path.join(root, 'shop-round-1')
const run = (...extra) => {
  const result = spawnSync(process.execPath, [SCRIPT, '--json', `${base}.json`, ...extra], { encoding: 'utf8' })
  return { code: result.status, out: result.stdout + result.stderr }
}
const stage = () => JSON.parse(fs.readFileSync(`${base}.json`, 'utf8')).stage
const pass = (id, screens = ['home']) => ({ id, screens, verdict: 'pass', evidence: 'Measured at 375 and 1440.' })

function audit ({ round = {}, screen = {}, additionalScreens = [], rows, html = '', worker = 'home' }) {
  fs.rmSync(`${base}-work`, { recursive: true, force: true })
  const dir = path.join(`${base}-work`, worker)
  fs.mkdirSync(dir, { recursive: true })
  for (const width of [375, 1440]) fs.writeFileSync(path.join(dir, `home-${width}.jpg`), 'x')
  const captures = [375, 1440].map(width => ({ width, file: `home-${width}.jpg` }))
  fs.writeFileSync(path.join(dir, 'coverage.json'), JSON.stringify({
    screens: [{ id: 'home', mode: 'website', captures, ...screen }, ...additionalScreens], checks: rows,
  }))
  fs.writeFileSync(`${base}.json`, JSON.stringify({ stage: 'audit', level: 'clean', lang: 'en', ...round }))
  fs.writeFileSync(`${base}.html`, html)
  return dir
}
const replace = (rows, row) => rows.map(each => each.id === row.id ? row : each)
const clean = inFamily('C', 'CW').map(id => pass(id))
const section = checks => `<article class="finding" id="f" data-decide data-checks="${checks}"></article>`

try {
  audit({ rows: clean })
  assert.equal(run().code, 0, run().out)
  assert.equal(stage(), 'audit', 'a check alone opens nothing')
  assert.equal(run('--open').code, 0)
  assert.equal(stage(), 'report')
  assert.equal(JSON.parse(fs.readFileSync(`${base}.json`, 'utf8')).lang, 'en', 'other keys survive')
  assert.match(fs.readFileSync(`${base}-checks.md`, 'utf8'), /\| C1 \| home \| pass \|/)

  audit({ rows: clean.slice(1) })
  let result = run('--open')
  assert.equal(result.code, 1)
  assert.match(result.out, /C1: no verdict on home/)
  assert.equal(stage(), 'audit', 'a report with gaps stays closed')

  audit({ rows: clean, round: { level: 'refined' } })
  assert.match(run().out, /R1: no verdict on home/, 'refined adds the behaviour checks')
  assert.match(run().out, /RW1: no verdict on home/)
  assert.doesNotMatch(run().out, /RA1|F1|CX1/, 'checks for another mode or an option that is off are not asked for')
  audit({ rows: clean, round: { failures: true, trimCopy: true } })
  assert.match(run().out, /F1: no verdict/)
  assert.match(run().out, /CX1: no verdict/)
  audit({ rows: clean, screen: { mode: 'web-app' } })
  assert.match(run().out, /CA1: no verdict/)

  const untested = { id: 'C6', screens: ['home'], verdict: 'untested', evidence: 'Outside this pass.' }
  audit({ rows: replace(clean, untested) })
  assert.match(run().out, /C6 on home: untested needs a blocker/)
  audit({ rows: replace(clean, { ...untested, blocker: 'production' }) })
  assert.match(run().out, /no #unchecked line/)
  audit({ rows: replace(clean, { ...untested, blocker: 'production' }), html: '<p class="unchecked" id="unchecked">Not checked</p>' })
  assert.equal(run().code, 0)

  const failed = { id: 'C6', screens: ['home'], verdict: 'fail', evidence: '1.9:1' }
  audit({ rows: replace(clean, failed) })
  assert.match(run().out, /C6 on home: failed, but no section reports it/)
  audit({ rows: replace(clean, failed), html: `<!-- ${section('C6')} -->` })
  assert.equal(run().code, 1, 'a commented-out section reports nothing')
  audit({ rows: replace(clean, failed), html: section('C5 C6') })
  assert.equal(run().code, 0)
  audit({ rows: replace(clean, { ...failed, notShown: 'Two pixels off, not visible.' }) })
  assert.equal(run().code, 0)
  audit({ rows: replace(clean, { ...pass('C6'), evidence: ' ' }) })
  assert.match(run().out, /C6 on home: no evidence/)

  audit({ rows: clean, screen: { captures: [{ width: 375, file: 'home-375.jpg' }] } })
  assert.match(run().out, /no desktop picture/)
  audit({ rows: clean, screen: { captures: [{ width: 375, file: 'gone.jpg' }, { width: 1440, file: 'home-1440.jpg' }] } })
  assert.match(run().out, /no picture at gone\.jpg/)
  audit({ rows: clean, screen: { captures: [], missing: 'No browser on this host.' }, html: '<p id="unchecked">Not checked</p>' })
  assert.equal(run().code, 0, 'a host without a browser can report, once it says so')

  const desktop = [{ width: 1440, file: 'home-1440.jpg' }]
  const editor = { id: 'editor', mode: 'web-app', captures: desktop }
  const appChecks = inFamily('C', 'CA').map(id => pass(id, ['editor']))
  audit({ rows: [...clean, ...appChecks], additionalScreens: [editor] })
  assert.match(run().out, /web app: no phone picture in the sample/, 'a website picture cannot cover the app phone pass')

  const appHome = inFamily('C', 'CA').map(id => pass(id))
  audit({ rows: [...appHome, ...appChecks], screen: { mode: 'web-app' }, additionalScreens: [editor] })
  assert.equal(run('--open').code, 0, 'one web-app phone sample can cover a multi-screen round')

  const blockedPhone = { mode: 'web-app', captures: desktop, phoneMissing: 'The browser cannot resize to phone width.' }
  audit({ rows: appHome, screen: blockedPhone })
  assert.match(run().out, /no #unchecked line/, 'the report discloses a blocked phone sample')
  audit({ rows: appHome, screen: blockedPhone, html: '<p id="unchecked">Phone width could not be tested.</p>' })
  assert.equal(run().code, 0)
  audit({ rows: appHome, screen: { ...blockedPhone, captures: [] }, html: '<p id="unchecked">Phone width could not be tested.</p>' })
  assert.match(run().out, /no desktop picture/, 'a blocked phone pass still requires the desktop baseline')

  const desktopItem = audit({ rows: appHome, screen: { mode: 'web-app', captures: desktop } })
  fs.writeFileSync(path.join(desktopItem, 'findings.json'), '[]')
  assert.match(run('--item', desktopItem).out, /home.*no phone picture/, 'an individual in-depth screen still needs both baselines')

  const workflowRows = workflow.map(check => pass(check.id, ['home', 'editor']))
  const appWorkflow = audit({ rows: workflowRows, screen: { mode: 'web-app' }, additionalScreens: [editor] })
  fs.writeFileSync(path.join(appWorkflow, 'findings.json'), '[]')
  assert.equal(run('--item', appWorkflow, '--workflow').code, 0, 'an in-depth app workflow accepts a phone sample')

  const refined = inFamily('C', 'CW', 'R', 'RW').map(id => pass(id))
  audit({ rows: refined, round: { level: 'showcase' }, html: section('') })
  assert.match(run().out, /at least 6 enhancements; the report has 1 sections/)
  audit({ rows: refined, round: { level: 'showcase' }, html: section('').repeat(6) })
  assert.equal(run().code, 0)

  fs.rmSync(`${base}-work`, { recursive: true })
  assert.match(run().out, /no screens recorded/)

  /* In depth: one screen, then one workflow, each against its own findings. */
  const dir = audit({ rows: replace(clean, failed) })
  fs.writeFileSync(path.join(dir, 'findings.json'), '[]')
  assert.equal(run('--item', dir).code, 1)
  fs.writeFileSync(path.join(dir, 'findings.json'), JSON.stringify([{ check: 'C6' }]))
  assert.equal(run('--item', dir, '--open').code, 0)
  assert.equal(stage(), 'audit', 'one item never opens the report')
  assert.match(run('--item', dir, '--workflow').out, /WF1: no verdict/)
} finally {
  fs.rmSync(root, { recursive: true, force: true })
}

console.log('polish coverage: ok')
