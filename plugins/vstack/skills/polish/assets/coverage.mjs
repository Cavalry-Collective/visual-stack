#!/usr/bin/env node
/*
 * coverage.mjs — refuses to open a Polish report whose audit has holes.
 *
 * A host with weaker instruction-following can check a handful of things, call
 * the rest "outside this pass", and publish a report that looks finished. This
 * compares what the audit recorded with what lenses.md asks for, so every host
 * is held to the same audit. It never asks for a number of findings: a product
 * with nothing wrong passes with an empty report.
 *
 *   node coverage.mjs --json <round>.json [--open]
 *        reads every <round>-work/<worker>/coverage.json, writes
 *        <round>-checks.md, and with --open sets the stage to `report`
 *   node coverage.mjs --json <round>.json --item <dir> [--workflow]
 *        checks one screen or workflow of an in-depth review, against the
 *        findings.json beside its coverage.json
 *
 * Exits 1 and names each gap when something is missing. The format of
 * coverage.json is in lenses.md, "Covering the page".
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeAtomic } from '../../../lib/live-link.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const LENSES = path.join(HERE, '../lenses.md')
const INDEPTH = path.join(HERE, '../../../experimental/polish-indepth/SKILL.md')

const PHONE_MAX = 430
const DESKTOP_MIN = 1280
const SHOWCASE_MIN_SECTIONS = 6
const VERDICTS = ['pass', 'fail', 'na', 'untested']
const MODES = ['website', 'web-app']
/* What can genuinely stop a check. Running short of time or scope is not here,
   because that is the gap this file exists to catch. */
const BLOCKERS = ['production', 'sign-in', 'no-browser', 'host-tool', 'owner', 'workflow']

/* Which checks a prefix belongs to. `mode` is absent for "Both modes". */
const FAMILIES = {
  C: { when: () => true },
  CW: { when: () => true, mode: 'website' },
  CA: { when: () => true, mode: 'web-app' },
  CX: { when: round => round.trimCopy === true },
  R: { when: round => round.level !== 'clean' },
  RW: { when: round => round.level !== 'clean', mode: 'website' },
  RA: { when: round => round.level !== 'clean', mode: 'web-app' },
  F: { when: round => round.failures === true },
  WF: { when: () => true },
}

/** Every check a document defines, in order, as `- **C1 · Name.**`. */
export function checksIn (markdown) {
  return [...markdown.matchAll(/^- \*\*([A-Z]+)(\d+) · /gm)].map(([, prefix, number]) => {
    if (!FAMILIES[prefix]) throw new Error(`check ${prefix}${number} has an unknown prefix`)
    return { id: prefix + number, ...FAMILIES[prefix] }
  })
}

const isText = value => typeof value === 'string' && value.trim() !== ''
const capturesOf = screen => Array.isArray(screen.captures) ? screen.captures : []
const hasPhone = screen => capturesOf(screen).some(capture => capture.width <= PHONE_MAX)

function screenGaps (screen, dir, requirePhonePerScreen) {
  const where = `screen "${screen.id}"`
  const gaps = []
  if (!MODES.includes(screen.mode)) gaps.push(`${where}: mode must be ${MODES.join(' or ')}`)
  const captures = capturesOf(screen)
  for (const capture of captures) {
    if (!isText(capture.file) || !fs.existsSync(path.resolve(dir, capture.file))) gaps.push(`${where}: no picture at ${capture.file}`)
  }
  if (isText(screen.missing)) return gaps
  if ((requirePhonePerScreen || screen.mode === 'website') && !hasPhone(screen) && !isText(screen.phoneMissing)) {
    gaps.push(`${where}: no phone picture, and no reason it could not be taken`)
  }
  if (!captures.some(capture => capture.width >= DESKTOP_MIN)) gaps.push(`${where}: no desktop picture, and no "missing" reason`)
  return gaps
}

function verdictGaps (row, reported) {
  const where = `${row.id} on ${(row.screens || []).join(', ')}`
  if (!VERDICTS.includes(row.verdict)) return [`${where}: verdict must be one of ${VERDICTS.join(', ')}`]
  const gaps = []
  if (!isText(row.evidence)) gaps.push(`${where}: no evidence`)
  if (row.verdict === 'untested' && !BLOCKERS.includes(row.blocker)) {
    gaps.push(`${where}: untested needs a blocker, one of ${BLOCKERS.join(', ')}. Otherwise test it`)
  }
  if (row.verdict === 'fail' && !reported.has(row.id) && !isText(row.notShown)) {
    gaps.push(`${where}: failed, but no section reports it and "notShown" gives no reason`)
  }
  return gaps
}

/**
 * What an audit left out.
 * @param parts    [{dir, screens, checks}], one per coverage.json
 * @param checks   the checks the document defines, from checksIn
 * @param round    the answers file
 * @param reported Set of check ids that a finding reports
 * @param requirePhonePerScreen whether this is an individually reviewed in-depth screen
 */
export function findGaps ({ parts, checks, round, reported, requirePhonePerScreen = false }) {
  const screens = parts.flatMap(part => part.screens)
  const rows = parts.flatMap(part => part.checks)
  if (!screens.length) return ['no screens recorded']
  const gaps = parts.flatMap(part => part.screens.flatMap(screen => screenGaps(screen, part.dir, requirePhonePerScreen)))
  const appScreens = screens.filter(screen => screen.mode === 'web-app')
  const sampled = appScreens.some(screen => hasPhone(screen) || isText(screen.phoneMissing))
  if (!requirePhonePerScreen && !sampled && appScreens.some(screen => !isText(screen.missing))) {
    gaps.push('web app: no phone picture in the sample')
  }
  gaps.push(...rows.flatMap(row => verdictGaps(row, reported)))
  for (const check of checks.filter(each => each.when(round))) {
    const covered = new Set(rows.filter(row => row.id === check.id).flatMap(row => row.screens || []))
    const left = screens.filter(screen => (!check.mode || screen.mode === check.mode) && !covered.has(screen.id))
    if (left.length) gaps.push(`${check.id}: no verdict on ${[...new Set(left.map(screen => screen.id))].join(', ')}`)
  }
  return gaps
}

function readPart (dir) {
  const file = path.join(dir, 'coverage.json')
  let part
  try { part = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) { throw new Error(`${file}: ${error.message}`) }
  if (!Array.isArray(part?.screens) || !Array.isArray(part?.checks)) throw new Error(`${file}: needs "screens" and "checks" lists`)
  return { dir, screens: part.screens, checks: part.checks }
}

function readWork (work) {
  if (!fs.existsSync(work)) return []
  return fs.readdirSync(work).sort()
    .map(name => path.join(work, name))
    .filter(dir => fs.existsSync(path.join(dir, 'coverage.json')))
    .map(readPart)
}

/** The template's comments show example markup, which must not count as a section. */
function withoutComments (html) {
  const [start, ...rest] = html.split('<!--')
  return start + rest.map(part => part.includes('-->') ? part.slice(part.indexOf('-->') + 3) : '').join('')
}

const cell = value => String(value ?? '').replaceAll('|', '\\|').replace(/\s+/g, ' ')
function verdictTable (parts) {
  const rows = parts.flatMap(part => part.checks).map(row =>
    `| ${[row.id, (row.screens || []).join(', '), row.verdict, row.evidence, row.notShown || row.blocker].map(cell).join(' | ')} |`)
  return ['| Check | Screens | Verdict | Evidence | Not shown or blocked |', '|---|---|---|---|---|', ...rows, ''].join('\n')
}

function main (argv) {
  const arg = name => { const at = argv.indexOf(name); return at === -1 ? null : argv[at + 1] }
  const json = arg('--json')
  if (!json) { console.error('--json <round>.json is required'); return 2 }
  const base = json.replace(/\.json$/, '')
  const round = JSON.parse(fs.readFileSync(json, 'utf8'))
  if (!['clean', 'refined', 'showcase'].includes(round.level)) { console.error(`${json} holds no level yet`); return 2 }

  const item = arg('--item')
  const workflow = argv.includes('--workflow')
  const all = checksIn(fs.readFileSync(workflow ? INDEPTH : LENSES, 'utf8'))
  const parts = item ? [readPart(item)] : readWork(`${base}-work`)
  let reported, gaps
  if (item) {
    const findings = JSON.parse(fs.readFileSync(path.join(item, 'findings.json'), 'utf8'))
    reported = new Set(findings.map(finding => finding.check))
    gaps = findGaps({ parts, checks: all, round, reported, requirePhonePerScreen: !workflow })
  } else {
    const html = withoutComments(fs.readFileSync(`${base}.html`, 'utf8'))
    const sections = html.match(/<article\b[^>]*\bdata-decide\b[^>]*>/g) || []
    reported = new Set(sections.flatMap(tag => (tag.match(/data-checks="([^"]*)"/)?.[1] || '').split(/\s+/)))
    gaps = findGaps({ parts, checks: all, round, reported })
    if (round.level === 'showcase' && sections.length < SHOWCASE_MIN_SECTIONS) {
      gaps.push(`showcase proposes at least ${SHOWCASE_MIN_SECTIONS} enhancements; the report has ${sections.length} sections`)
    }
    const incomplete = parts.some(part => part.checks.some(row => row.verdict === 'untested') ||
      part.screens.some(screen => isText(screen.missing) || isText(screen.phoneMissing)))
    if (incomplete && !/<p\b[^>]*\bid="unchecked"[^>]*>/.test(html)) gaps.push('something went untested, but the report has no #unchecked line saying so')
    writeAtomic(`${base}-checks.md`, verdictTable(parts))
  }

  if (gaps.length) {
    console.log(`GAPS      ${gaps.length}`)
    for (const gap of gaps) console.log(`  ${gap}`)
    return 1
  }
  const rows = parts.flatMap(part => part.checks)
  const count = verdict => rows.filter(row => row.verdict === verdict).length
  console.log(`COVERED   ${parts.flatMap(part => part.screens).length} screens · ${VERDICTS.map(verdict => `${count(verdict)} ${verdict}`).join(' · ')}`)
  if (argv.includes('--open') && !item) {
    writeAtomic(json, JSON.stringify({ ...round, stage: 'report' }, null, 2))
    console.log('OPENED    the report is on the page')
  }
  return 0
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)) } catch (error) { console.error(error.message); process.exitCode = 2 }
}
