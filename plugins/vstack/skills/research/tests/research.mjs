#!/usr/bin/env node
/*
 * The research board's pure rules, grouped by rule, then the two commands the
 * agent runs, `start` and `sync`, in a temp project.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  validateWork, checkSelfContained, placeOnPlane, mergeWork, embedAssets, assetRevision, StartedOver,
  PLANE, MAX_SHOT_BYTES,
} from '../assets/research.mjs'

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CLI = path.join(SKILL, 'assets', 'research.mjs')
const BOARD = path.join(SKILL, 'assets', 'board.html')
const research = (...argv) => spawnSync(process.execPath, [CLI, ...argv], { encoding: 'utf8' })

// The smallest valid PNG: one transparent pixel.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
const ROUND = '<!doctype html><html><head><meta charset="utf-8"><title>Round</title><style>body{font:16px system-ui}</style></head><body><h1>Portal</h1><script>document.title="ok"</script></body></html>'

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vstack-research-test-'))

const reference = (id, x, y, extra = {}) => ({
  id, name: `Product ${id}`, title: `Pattern ${id}`, why: 'Shows the pattern this idea needs.',
  source: `https://example.com/${id}`, x, y, shots: [], ...extra,
})
const questions = {
  directions: ['A simpler overview', 'A more guided experience', 'More room to explore'],
  audience: ['Clients', 'The team', 'Finance'],
  action: ['Approve', 'Compare', 'Save'],
}

try {
  /* ── validateWork ── */
  {
    const dir = path.join(temp, 'subject')
    fs.mkdirSync(path.join(dir, 'shots'), { recursive: true })
    fs.mkdirSync(path.join(dir, 'rounds'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'shots', 'r1-1.png'), PNG)
    fs.writeFileSync(path.join(dir, 'rounds', 'round-1.html'), ROUND)
    const valid = {
      run: 'abc123', handled: 1, stage: 'rating',
      progress: [{ id: 'explore', text: 'Explore', done: true }, { id: 'compare', text: 'Compare', done: true }, { id: 'capture', text: 'Capture', done: false }],
      references: [reference('r1', 20, 30, { shots: [{ file: 'shots/r1-1.png', caption: 'Home' }], tint: '#becabc' }), reference('r2', 70, 80)],
      note: '', problem: '', questions,
      rounds: [{ n: 1, parent: null, comment: '', name: 'Feed', summary: 'Leads with updates.', file: 'rounds/round-1.html' }],
    }
    assert.deepEqual(validateWork(valid, dir), [], 'a complete work file is valid')
    assert.deepEqual(validateWork({ run: 'abc123', handled: 0 }, dir), [], 'a fresh work file is valid')

    const errors = work => validateWork({ ...valid, ...work }, dir).join('\n')
    assert.match(errors({ references: [reference('r1', 120, 30)] }), /references\[0\]\.x: must be 0–100/)
    assert.match(errors({ references: [reference('r1', 20, -1)] }), /references\[0\]\.y: must be 0–100/)
    assert.match(errors({ references: [reference('r1', 1, 1), reference('r1', 2, 2)] }), /references\[1\]\.id: duplicate/)
    assert.match(errors({ references: [reference('x9', 1, 1)] }), /references\[0\]\.id/)
    assert.match(errors({ references: [reference('r1', 1, 1, { source: 'http://example.com' })] }), /references\[0\]\.source: must be an https URL/)
    assert.match(errors({ references: [reference('r1', 1, 1, { why: 'w'.repeat(121) })] }), /references\[0\]\.why: at most 120 characters/)
    assert.match(errors({ references: Array.from({ length: 9 }, (_, i) => reference(`r${i + 1}`, 1, 1)) }), /references: at most 8/)
    assert.match(errors({ references: [reference('r1', 1, 1, { shots: [{ file: '../escape.png', caption: '' }] })] }), /references\[0\]\.shots\[0\]\.file: must stay inside/)
    assert.match(errors({ references: [reference('r1', 1, 1, { shots: [{ file: 'shots/none.png', caption: '' }] })] }), /references\[0\]\.shots\[0\]\.file: not found/)
    fs.writeFileSync(path.join(dir, 'shots', 'big.png'), Buffer.alloc(MAX_SHOT_BYTES + 1))
    assert.match(errors({ references: [reference('r1', 1, 1, { shots: [{ file: 'shots/big.png', caption: '' }] })] }), /references\[0\]\.shots\[0\]\.file: larger than 2 MB/)
    assert.match(errors({ references: [reference('r1', 1, 1, { shots: [1, 2, 3, 4, 5, 6, 7].map(() => ({ file: 'shots/r1-1.png', caption: '' })) })] }), /references\[0\]\.shots: at most 6/)
    assert.match(errors({ progress: [{ id: 'a', text: 'A', done: false }, { id: 'a', text: 'B', done: false }, { id: 'c', text: 'C', done: false }] }), /progress\[1\]\.id: duplicate/)
    assert.match(errors({ progress: [{ id: 'a', text: 'A', done: false }] }), /progress: 3 to 5 steps/)
    assert.match(errors({ handled: -1 }), /handled: must be a whole number/)
    assert.match(errors({ note: 'n'.repeat(301) }), /note: one sentence/)
    assert.match(errors({ questions: { ...questions, audience: ['One'] } }), /questions\.audience: 3 options/)
    assert.match(errors({ questions: null }), /questions: written before the board moves to rating/)
    assert.match(errors({ references: [] }), /references: the board needs at least one to leave research/)
    assert.match(errors({ rounds: [{ ...valid.rounds[0], n: 2 }] }), /rounds\[0\]\.n: must be 1/)
    assert.match(errors({ rounds: [{ ...valid.rounds[0], parent: 1 }] }), /rounds\[0\]\.parent: null for round 1/)
    assert.match(errors({ rounds: [valid.rounds[0], { ...valid.rounds[0], n: 2, parent: 3, file: 'rounds/round-2.html' }] }), /rounds\[1\]\.parent: an earlier round/)
    assert.match(errors({ rounds: [{ ...valid.rounds[0], file: 'rounds/other.html' }] }), /rounds\[0\]\.file: must be rounds\/round-1\.html/)
    assert.match(errors({ stage: 'mockup', rounds: [] }), /rounds: the board needs one to show the mockup/)
    assert.match(errors({ stage: 'refining' }), /stage: rating or mockup/)
  }

  /* ── checkSelfContained ── */
  {
    assert.deepEqual(checkSelfContained(ROUND), [], 'inline style and script load nothing')
    assert.deepEqual(checkSelfContained('<a href="https://example.com">Source</a><img src="data:image/png;base64,AAAA">'), [],
      'a plain link and a data URI are allowed')
    const found = checkSelfContained(`
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
      <script src="//cdn.example.com/app.js"></script>
      <img src="http://example.com/a.png"><iframe src="https://example.com/embed"></iframe>
      <video poster="https://example.com/p.jpg"></video><img srcset="a.png 1x, https://example.com/b.png 2x">
      <style>@import url("theme.css"); .hero{background:url('https://example.com/bg.jpg')}</style>`)
    for (const url of ['https://fonts.googleapis.com', '//cdn.example.com/app.js', 'http://example.com/a.png',
      'https://example.com/embed', 'https://example.com/p.jpg', 'https://example.com/b.png', '@import', 'https://example.com/bg.jpg']) {
      assert.ok(found.some(line => line.includes(url)), `flags ${url}: ${found.join(' | ')}`)
    }
  }

  /* ── placeOnPlane ── */
  {
    const refs = [reference('r1', 10, 20), reference('r2', 40, 30), reference('r3', 80, 25),
      reference('r4', 20, 80), reference('r5', 55, 75), reference('r6', 90, 90)]
    const placed = placeOnPlane(refs)
    assert.deepEqual(placeOnPlane(refs), placed, 'the same references always land in the same places')
    const inside = ({ left, top }) => left >= PLANE.left && left <= PLANE.right && top >= PLANE.top && top <= PLANE.bottom
    const apart = (a, b) => Math.abs(a.left - b.left) >= PLANE.gapX - 1e-9 || Math.abs(a.top - b.top) >= PLANE.gapY - 1e-9
    const checkAll = (list, result) => {
      for (const ref of list) assert.ok(inside(result[ref.id]), `${ref.id} sits inside the inset: ${JSON.stringify(result[ref.id])}`)
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          assert.ok(apart(result[list[i].id], result[list[j].id]), `${list[i].id} and ${list[j].id} keep apart`)
        }
      }
    }
    checkAll(refs, placed)
    for (const ref of refs) {
      const { left, top } = placed[ref.id]
      assert.equal(left < 50, ref.x < 50, `${ref.id} keeps its side of the familiar–exploratory axis`)
      assert.equal(top < 50, ref.y < 50, `${ref.id} keeps its side of the structured–open axis`)
    }
    assert.ok(placed.r1.left < placed.r2.left, 'order along an axis is kept inside a quadrant')

    const crowded = Array.from({ length: 8 }, (_, i) => reference(`r${i + 1}`, 10 + i, 10 + i))
    checkAll(crowded, placeOnPlane(crowded))
    assert.deepEqual(placeOnPlane([]), {})
  }

  /* ── mergeWork ── */
  {
    const doc = {
      version: 1, subject: 'idea', run: 'k1', stage: 'researching', lang: 'zh',
      brief: { text: 'An idea', attachments: [] }, request: { n: 1, kind: 'research' }, handled: 0,
      progress: [], references: [], note: '', questions: null, votes: { r1: { vote: 'like' } }, answers: [],
      rounds: [], current: null, problem: '', assets: '',
    }
    const work = { run: 'k1', handled: 0, progress: [{ id: 'a', text: 'A', done: true }], references: [reference('r1', 1, 1)], stage: 'rating' }
    const merged = mergeWork(doc, work)
    assert.deepEqual(merged.progress, work.progress, 'agent keys are copied')
    assert.deepEqual(merged.votes, doc.votes, 'owner keys are kept')
    assert.equal(merged.lang, 'zh')
    assert.equal(merged.stage, 'researching', 'the stage waits for the request to be handled')
    const done = mergeWork(doc, { ...work, handled: 1 })
    assert.equal(done.stage, 'rating', 'a handled request moves research on to rating')
    assert.equal(done.handled, 1)
    assert.equal(mergeWork({ ...doc, stage: 'refining' }, { ...work, handled: 1 }).stage, 'refining',
      'the agent never moves a stage the owner is on')
    assert.equal(mergeWork({ ...doc, stage: 'building' }, { ...work, handled: 1 }).stage, 'building',
      'rating is reached from research only')
    const built = mergeWork({ ...doc, stage: 'building', request: { n: 3, kind: 'regenerate' }, current: 1 },
      { run: 'k1', handled: 3, stage: 'mockup', rounds: [{ n: 1 }, { n: 2 }] })
    assert.equal(built.stage, 'mockup', 'a handled build shows the mockup')
    assert.equal(built.current, 2, 'the new round is the one on screen')
    assert.equal(mergeWork(done, { ...work, handled: 1 }), null, 'nothing changed writes nothing')
    assert.equal(mergeWork(done, { ...work, handled: 1 }, 'rev2').assets, 'rev2', 'a new revision is a change')
    assert.throws(() => mergeWork(doc, { ...work, run: 'other' }), StartedOver, 'another run is refused')
  }

  /* ── embedAssets and assetRevision ── */
  {
    const page = '<html><script type="application/json" id="research-assets">{"revision":""}</script><p>after</p></html>'
    const assets = { placements: { r1: { left: 20, top: 30 } }, shots: {}, attachments: {}, rounds: { 1: '</script><b>' } }
    const revision = assetRevision(assets)
    assert.match(revision, /^[0-9a-f]{12}$/)
    assert.equal(assetRevision({ ...assets, snapshot: { votes: { r1: 'like' } } }), revision, 'the snapshot is not part of the revision')
    assert.equal(assetRevision({ ...assets, revision: 'old' }), revision, 'the revision does not hash itself')
    assert.notEqual(assetRevision({ ...assets, rounds: { 1: 'other' } }), revision)
    const out = embedAssets(page, { ...assets, revision })
    assert.ok(!out.includes('</script><b>'), 'markup inside the data cannot close the block')
    assert.ok(out.endsWith('<p>after</p></html>'))
    const json = out.match(/id="research-assets">([\s\S]*?)<\/script>/)[1]
    assert.equal(JSON.parse(json).rounds[1], '</script><b>', 'the escaped data reads back unchanged')
    assert.equal(embedAssets(out, { ...assets, revision }), out, 'embedding twice is the same page')
    assert.throws(() => embedAssets('<html></html>', assets), /research-assets/, 'a page with no block is refused')
    assert.throws(() => embedAssets(page + page, assets), /research-assets/, 'a page with two blocks is refused')
  }

  /* ── start ── */
  const root = path.join(temp, 'project')
  fs.mkdirSync(root)
  const base = path.join(root, '.vstack', 'local', 'research')
  const json = path.join(base, 'client-portal.json')
  const subject = path.join(base, 'client-portal')
  const readDoc = () => JSON.parse(fs.readFileSync(json, 'utf8'))
  const readWork = () => JSON.parse(fs.readFileSync(path.join(subject, 'work.json'), 'utf8'))
  const writeWork = work => fs.writeFileSync(path.join(subject, 'work.json'), JSON.stringify(work))
  {
    assert.equal(research('start', '--root', root, '--subject', 'Bad Slug').status, 2, 'a slug outside [a-z0-9-] is refused')
    assert.equal(research('start', '--root', root).status, 2, 'a subject is required')
    const started = research('start', '--root', root, '--subject', 'client-portal')
    assert.equal(started.status, 0, started.stderr)
    assert.deepEqual(started.stdout.trim().split('\n'), [`json ${json}`, `page ${path.join(base, 'client-portal.html')}`, `dir ${subject}`])
    const doc = readDoc()
    assert.equal(doc.version, 1)
    assert.equal(doc.subject, 'client-portal')
    assert.equal(doc.stage, 'scratchpad')
    assert.deepEqual(doc.request, { n: 0 })
    assert.match(doc.run, /^[a-z0-9]{6,}$/)
    assert.equal(readWork().run, doc.run, 'work.json carries the same run')
    assert.ok(fs.readFileSync(path.join(base, 'client-portal.html'), 'utf8').includes('id="research-assets"'), 'the page is copied')

    // Resume keeps the document as it is.
    fs.writeFileSync(json, JSON.stringify({ ...doc, stage: 'refining', votes: { r1: { vote: 'like' } } }))
    assert.equal(research('start', '--root', root, '--subject', 'client-portal').status, 0)
    assert.equal(readDoc().stage, 'refining', 'start again resumes at the saved stage')
    assert.deepEqual(readDoc().votes, { r1: { vote: 'like' } })
  }

  /* ── sync ── */
  {
    let doc = readDoc()
    // The page sent the brief with an image, and asked for research.
    const dataUrl = 'data:image/png;base64,' + PNG.toString('base64')
    fs.writeFileSync(json, JSON.stringify({ ...doc, stage: 'researching', request: { n: 1, kind: 'research' }, brief: { text: 'A portal', attachments: [{ name: 'sketch.png', dataUrl }] } }))
    let synced = research('sync', '--json', json)
    assert.equal(synced.status, 0, synced.stderr)
    assert.match(synced.stdout, /^synced [0-9a-f]{12}/)
    doc = readDoc()
    const attachment = doc.brief.attachments[0]
    assert.equal(attachment.dataUrl, undefined, 'the image leaves the document')
    assert.match(attachment.file, /^attachments\/[0-9a-f]{8}\.png$/)
    assert.ok(fs.readFileSync(path.join(subject, attachment.file)).equals(PNG), 'the image is kept as a file')
    assert.equal(research('sync', '--json', json).stdout.trim(), 'unchanged', 'a second sync writes nothing')
    const mtime = fs.statSync(json).mtimeMs
    assert.equal(research('sync', '--json', json).stdout.trim(), 'unchanged')
    assert.equal(fs.statSync(json).mtimeMs, mtime, 'nothing changed leaves the document alone')

    // Research finishes: references with a screenshot, then rating.
    fs.mkdirSync(path.join(subject, 'shots'), { recursive: true })
    fs.writeFileSync(path.join(subject, 'shots', 'r1-1.png'), PNG)
    writeWork({ ...readWork(), handled: 1, stage: 'rating', questions,
      progress: [{ id: 'a', text: 'A', done: true }, { id: 'b', text: 'B', done: true }, { id: 'c', text: 'C', done: true }],
      references: [reference('r1', 20, 20, { shots: [{ file: 'shots/r1-1.png', caption: 'Home' }] }), reference('r2', 80, 80)] })
    synced = research('sync', '--json', json)
    assert.equal(synced.status, 0, synced.stderr)
    doc = readDoc()
    assert.equal(doc.stage, 'rating')
    const page = fs.readFileSync(path.join(base, 'client-portal.html'), 'utf8')
    const assets = JSON.parse(page.match(/id="research-assets">([\s\S]*?)<\/script>/)[1])
    assert.equal(assets.revision, doc.assets, 'the page carries the revision the document names')
    assert.match(assets.shots['shots/r1-1.png'], /^data:image\/png;base64,/)
    assert.match(assets.attachments[attachment.file], /^data:image\/png;base64,/)
    assert.ok(assets.placements.r1 && assets.placements.r2)
    assert.equal(assets.snapshot.stage, 'rating', 'the page holds a snapshot for opening off disk')

    // A round that loads a web font is refused, and nothing is written.
    fs.mkdirSync(path.join(subject, 'rounds'), { recursive: true })
    fs.writeFileSync(path.join(subject, 'rounds', 'round-1.html'), ROUND.replace('</head>', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"></head>'))
    writeWork({ ...readWork(), rounds: [{ n: 1, parent: null, comment: '', name: 'Feed', summary: 'Updates first.', file: 'rounds/round-1.html' }] })
    const refused = research('sync', '--json', json)
    assert.equal(refused.status, 1)
    assert.match(refused.stderr, /rounds\/round-1\.html: loads https:\/\/fonts\.googleapis\.com/)
    assert.equal(readDoc().rounds.length, 0, 'a refused sync writes nothing')

    // Another run on the board means the owner started over.
    writeWork({ ...readWork(), run: 'stale1', rounds: [] })
    assert.equal(research('sync', '--json', json).status, 3, 'STARTED_OVER')
    assert.match(research('sync', '--json', json).stdout + research('sync', '--json', json).stderr, /STARTED_OVER/)
    assert.equal(research('sync', '--json', '/nowhere.json').status, 2, 'a missing document is a bad argument')
  }

  /* ── start --fresh ── */
  {
    const doc = readDoc()
    fs.writeFileSync(json, JSON.stringify({ ...doc, run: 'fresh1', stage: 'scratchpad', request: { n: 5, kind: 'start-over' },
      brief: { text: '', attachments: [] }, votes: {}, answers: [], current: null }))
    const fresh = research('start', '--root', root, '--subject', 'client-portal', '--fresh')
    assert.equal(fresh.status, 0, fresh.stderr)
    const after = readDoc()
    assert.equal(after.run, 'fresh1', 'the run the page set is kept')
    assert.deepEqual(after.references, [], 'the agent keys are emptied')
    assert.equal(after.handled, 5, 'the start-over request counts as handled')
    assert.equal(readWork().run, 'fresh1')
    assert.ok(!fs.existsSync(path.join(subject, 'shots')), 'the old screenshots are deleted')
    assert.ok(!fs.existsSync(path.join(subject, 'attachments')), 'the old attachments are deleted')
    const clean = fs.readFileSync(path.join(base, 'client-portal.html'), 'utf8')
    assert.ok(!clean.includes('data:image/png'), 'the page copy holds no old image')
    assert.equal(fs.readFileSync(BOARD, 'utf8').includes('data:image'), false, 'the shipped board holds no sample image')
  }

  console.log('research: ok')
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}
