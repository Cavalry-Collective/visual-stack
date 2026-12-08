#!/usr/bin/env node
/*
 * research.mjs — the agent's only way to write the research board.
 *
 *   node research.mjs start --root <project root> --subject <slug> [--fresh]
 *   node research.mjs sync  --json <.vstack/local/research/<subject>.json>
 *
 * The page and the agent share one JSON document over lib/json-bridge.mjs, and
 * each key has one writer. The agent writes its keys to <subject>/work.json and
 * runs `sync`, which merges them into the document. The page saves the whole
 * document on every vote while the agent may still be writing, so work.json is
 * the source of truth for the agent's keys and the next sync repairs any copy
 * the page sent back stale.
 *
 * Images and mockups never go into the document: the bridge keeps every
 * version of it, and caps a save at 8 MB. `sync` embeds them into the page copy
 * the bridge serves instead, and the open tab reloads into it when the
 * document's `assets` revision moves.
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { workDir, subjectDir, TOOL } from '../../../lib/workdir.mjs'
import { writeAtomic } from '../../../lib/live-link.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BOARD = path.join(HERE, 'board.html')

export const MAX_SHOT_BYTES = 2 * 1024 * 1024
const MAX_REFERENCES = 8
const MAX_SHOTS = 3
const MAX_WHY = 120
const MAX_SENTENCE = 300
const SLUG = /^[a-z0-9-]{1,40}$/
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' }
const AGENT_KEYS = ['progress', 'references', 'note', 'questions', 'rounds', 'problem', 'handled']
/* The stage moves the agent makes, each from the one stage it ends. */
const AGENT_MOVES = { rating: 'researching', mockup: 'building' }
const ASSETS_BLOCK = /(<script type="application\/json" id="research-assets">)([\s\S]*?)(<\/script>)/g

export class StartedOver extends Error {
  constructor () { super('STARTED_OVER: the board was started over; stop the current work'); this.name = 'StartedOver' }
}

const isText = value => typeof value === 'string'
const isWhole = value => Number.isInteger(value) && value >= 0
const clone = value => JSON.parse(JSON.stringify(value))

/** Resolves a file named in work.json, or null when it would leave the subject folder. */
function insideSubject (dir, file) {
  if (!isText(file) || !file) return null
  const full = path.resolve(dir, file)
  return full.startsWith(path.resolve(dir) + path.sep) ? full : null
}

/** The errors in the agent's work file, as `field: rule` lines. Empty means valid. */
export function validateWork (work, dir) {
  const errors = []
  const fail = (field, rule) => errors.push(`${field}: ${rule}`)
  if (!work || typeof work !== 'object') return ['work.json: must be an object']
  if (!isText(work.run) || !work.run) fail('run', 'required')
  if (work.handled !== undefined && !isWhole(work.handled)) fail('handled', 'must be a whole number')
  if (work.stage !== undefined && work.stage !== null && !(work.stage in AGENT_MOVES)) fail('stage', 'rating or mockup, or left out')
  for (const key of ['note', 'problem']) {
    if (work[key] === undefined) continue
    if (!isText(work[key])) fail(key, 'must be text')
    else if (work[key].length > MAX_SENTENCE) fail(key, `one sentence, at most ${MAX_SENTENCE} characters`)
  }

  const progress = work.progress ?? []
  if (!Array.isArray(progress)) fail('progress', 'must be a list')
  else {
    if (progress.length && (progress.length < 3 || progress.length > 5)) fail('progress', '3 to 5 steps')
    const ids = new Set()
    progress.forEach((step, i) => {
      if (!step || !isText(step.id) || !step.id) fail(`progress[${i}].id`, 'required')
      else if (ids.has(step.id)) fail(`progress[${i}].id`, 'duplicate')
      else ids.add(step.id)
      if (!isText(step?.text) || !step.text) fail(`progress[${i}].text`, 'required')
      if (typeof step?.done !== 'boolean') fail(`progress[${i}].done`, 'true or false')
    })
  }

  const references = work.references ?? []
  if (!Array.isArray(references)) fail('references', 'must be a list')
  else {
    if (references.length > MAX_REFERENCES) fail('references', `at most ${MAX_REFERENCES}`)
    if (work.stage === 'rating' && !references.length) fail('references', 'the board needs at least one to leave research')
    const ids = new Set()
    references.forEach((ref, i) => {
      const at = `references[${i}]`
      if (!ref || typeof ref !== 'object') { fail(at, 'must be an object'); return }
      if (!/^r[1-8]$/.test(ref.id ?? '')) fail(`${at}.id`, 'r1 to r8')
      else if (ids.has(ref.id)) fail(`${at}.id`, 'duplicate')
      else ids.add(ref.id)
      for (const key of ['name', 'title', 'why']) if (!isText(ref[key]) || !ref[key].trim()) fail(`${at}.${key}`, 'required')
      if (isText(ref.why) && ref.why.length > MAX_WHY) fail(`${at}.why`, `at most ${MAX_WHY} characters`)
      let https = false
      try { https = new URL(ref.source).protocol === 'https:' } catch {}
      if (!https) fail(`${at}.source`, 'must be an https URL')
      for (const axis of ['x', 'y']) {
        if (typeof ref[axis] !== 'number' || !(ref[axis] >= 0 && ref[axis] <= 100)) fail(`${at}.${axis}`, 'must be 0–100')
      }
      if (ref.tint !== undefined && !/^#[0-9a-f]{3,8}$/i.test(ref.tint)) fail(`${at}.tint`, 'a hex colour')
      const shots = ref.shots ?? []
      if (!Array.isArray(shots)) { fail(`${at}.shots`, 'must be a list'); return }
      if (shots.length > MAX_SHOTS) fail(`${at}.shots`, `at most ${MAX_SHOTS}`)
      shots.slice(0, MAX_SHOTS).forEach((shot, n) => {
        const field = `${at}.shots[${n}]`
        if (!isText(shot?.caption)) fail(`${field}.caption`, 'must be text')
        const full = insideSubject(dir, shot?.file)
        if (!full) { fail(`${field}.file`, 'must stay inside the subject folder'); return }
        if (!(path.extname(full).slice(1).toLowerCase() in IMAGE_TYPES)) fail(`${field}.file`, 'a png, jpg, webp, gif or avif image')
        if (!fs.existsSync(full)) fail(`${field}.file`, 'not found')
        else if (fs.statSync(full).size > MAX_SHOT_BYTES) fail(`${field}.file`, 'larger than 2 MB')
      })
    })
  }

  if (work.questions !== undefined && work.questions !== null) {
    for (const key of ['directions', 'audience', 'action']) {
      const options = work.questions[key]
      if (!Array.isArray(options) || options.length !== 3 || !options.every(option => isText(option) && option.trim())) {
        fail(`questions.${key}`, '3 options')
      }
    }
  } else if (work.stage === 'rating') fail('questions', 'written before the board moves to rating')

  const rounds = work.rounds ?? []
  if (!Array.isArray(rounds)) fail('rounds', 'must be a list')
  else {
    if (work.stage === 'mockup' && !rounds.length) fail('rounds', 'the board needs one to show the mockup')
    rounds.forEach((round, i) => {
      const at = `rounds[${i}]`
      const n = i + 1
      if (round?.n !== n) fail(`${at}.n`, `must be ${n}`)
      if (n === 1 && round?.parent !== null) fail(`${at}.parent`, 'null for round 1')
      if (n > 1 && !(Number.isInteger(round?.parent) && round.parent >= 1 && round.parent < n)) fail(`${at}.parent`, 'an earlier round')
      for (const key of ['comment', 'name', 'summary']) if (!isText(round?.[key])) fail(`${at}.${key}`, 'must be text')
      if (round?.file !== `rounds/round-${n}.html`) fail(`${at}.file`, `must be rounds/round-${n}.html`)
      else if (!fs.existsSync(path.join(dir, round.file))) fail(`${at}.file`, 'not found')
    })
  }
  return errors
}

/** The external resources a mockup would load. A plain link is not one: it opens a new tab when clicked. */
export function checkSelfContained (html) {
  const found = []
  const external = value => /^\s*(https?:)?\/\//i.test(value)
  const tag = /<(script|link|img|iframe|source|video|audio|embed|object|track|input)\b([^>]*)>/gi
  let match
  while ((match = tag.exec(html))) {
    const attrs = /\b(src|href|data|poster|srcset)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi
    let attr
    while ((attr = attrs.exec(match[2]))) {
      const value = attr[3] ?? attr[4] ?? attr[5] ?? ''
      const urls = attr[1].toLowerCase() === 'srcset' ? value.split(',').map(part => part.trim().split(/\s+/)[0]) : [value]
      for (const url of urls) if (external(url)) found.push(`loads ${url.trim()}`)
    }
  }
  const cssUrl = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi
  while ((match = cssUrl.exec(html))) if (external(match[2])) found.push(`loads ${match[2].trim()}`)
  if (/@import\b/i.test(html)) found.push('loads a stylesheet with @import')
  return [...new Set(found)]
}

/*
 * The plane, in percent of its field. A card is about a fifth of the field
 * wide and two fifths high at the smallest field the board draws (980 × 620),
 * so the plane holds two rows of four. Rows sit clear of the horizontal axis
 * and its end labels, and columns clear of the side labels.
 */
export const PLANE = { left: 15, right: 85, top: 25, bottom: 75, rowSpread: 3, gapX: 23.3, gapY: 44 }
const COLUMN = (PLANE.right - PLANE.left) / 3
const SIDES = { w: [PLANE.left, PLANE.left + COLUMN], e: [PLANE.right - COLUMN, PLANE.right] }
const round2 = value => Math.round(value * 100) / 100

/** Where each reference's card sits: its quadrant from x and y, two cards to a quadrant. */
export function placeOnPlane (references) {
  const quadrants = { nw: [], ne: [], sw: [], se: [] }
  const quadrantOf = ref => (ref.y < 50 ? 'n' : 's') + (ref.x < 50 ? 'w' : 'e')
  const overflow = []
  for (const ref of references) {
    const home = quadrants[quadrantOf(ref)]
    if (home.length < 2) home.push(ref)
    else overflow.push(ref)
  }
  // A crowded quadrant gives its extra card to the neighbour across the nearer axis.
  for (const ref of overflow) {
    const own = quadrantOf(ref)
    const acrossX = own[0] + (own[1] === 'w' ? 'e' : 'w')
    const acrossY = (own[0] === 'n' ? 's' : 'n') + own[1]
    const nearerX = Math.abs(ref.x - 50) <= Math.abs(ref.y - 50)
    const order = [...new Set([nearerX ? acrossX : acrossY, nearerX ? acrossY : acrossX, 'nw', 'ne', 'sw', 'se'])]
    quadrants[order.find(key => quadrants[key].length < 2)].push(ref)
  }
  const placed = {}
  for (const [key, refs] of Object.entries(quadrants)) {
    const [low, high] = SIDES[key[1]]
    const rowTop = key[0] === 'n' ? PLANE.top : PLANE.bottom - PLANE.rowSpread
    const sorted = [...refs].sort((a, b) => a.x - b.x || references.indexOf(a) - references.indexOf(b))
    sorted.forEach((ref, i) => {
      const along = PLANE.left + (ref.x / 100) * (PLANE.right - PLANE.left)
      const left = sorted.length === 1 ? Math.min(high, Math.max(low, along)) : i === 0 ? low : high
      const within = key[0] === 'n' ? ref.y / 50 : (ref.y - 50) / 50
      placed[ref.id] = { left: round2(left), top: round2(rowTop + Math.min(1, Math.max(0, within)) * PLANE.rowSpread) }
    })
  }
  return placed
}

/** The document with the agent's keys from work.json, or null when nothing changed. Throws StartedOver on another run. */
export function mergeWork (doc, work, assets) {
  if (doc.run !== work.run) throw new StartedOver()
  const next = clone(doc)
  for (const key of AGENT_KEYS) if (work[key] !== undefined) next[key] = clone(work[key])
  const handledNow = Number.isInteger(work.handled) && work.handled === (doc.request?.n ?? 0)
  if (handledNow && AGENT_MOVES[work.stage] === doc.stage) {
    next.stage = work.stage
    // The round the agent has just built is the one to show; the page keeps `current` from then on.
    if (work.stage === 'mockup' && next.rounds?.length) next.current = next.rounds[next.rounds.length - 1].n
  }
  if (assets !== undefined) next.assets = assets
  return JSON.stringify(next) === JSON.stringify(doc) ? null : next
}

/** A stable hash of everything the page shows from its embedded block, apart from the snapshot. */
export function assetRevision (assets) {
  const { snapshot, revision, ...shown } = assets
  return crypto.createHash('sha256').update(JSON.stringify(shown)).digest('hex').slice(0, 12)
}

/** The page with its one assets block replaced. The JSON is escaped so nothing in it can close the script element. */
export function embedAssets (pageHtml, assets) {
  const count = (pageHtml.match(ASSETS_BLOCK) || []).length
  if (count !== 1) throw new Error(`the page must hold exactly one research-assets block, found ${count}`)
  const json = JSON.stringify(assets).replace(/</g, '\\u003c')
  return pageHtml.replace(ASSETS_BLOCK, (whole, open, body, close) => open + json + close)
}

function embeddedRevision (pageHtml) {
  const match = pageHtml.match(/<script type="application\/json" id="research-assets">([\s\S]*?)<\/script>/)
  try { return JSON.parse(match[1]).revision ?? '' } catch { return '' }
}
const withoutAssets = pageHtml => pageHtml.replace(ASSETS_BLOCK, (whole, open, body, close) => open + close)

function dataUri (file) {
  const type = IMAGE_TYPES[path.extname(file).slice(1).toLowerCase()]
  return `data:${type};base64,${fs.readFileSync(file).toString('base64')}`
}

/** Moves images the page sent as data URIs into attachments/, named by their content so a repeat move is the same file. */
function moveAttachments (doc, dir) {
  const attachments = doc.brief?.attachments
  if (!Array.isArray(attachments) || !attachments.some(item => item?.dataUrl)) return doc
  const next = clone(doc)
  next.brief.attachments = attachments.map(item => {
    const match = /^data:image\/(png|jpeg|gif|webp|avif);base64,(.+)$/.exec(item?.dataUrl || '')
    if (!match) return item?.file ? { name: item.name, file: item.file } : item
    const bytes = Buffer.from(match[2], 'base64')
    const file = `attachments/${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.${match[1] === 'jpeg' ? 'jpg' : match[1]}`
    fs.mkdirSync(path.join(dir, 'attachments'), { recursive: true })
    fs.writeFileSync(path.join(dir, file), bytes)
    return { name: item.name, file }
  })
  return next
}

/** What the page shows that cannot travel in the document. References wait until research is done, so a found reference never reloads the page. */
function buildAssets (doc, dir) {
  const assets = { placements: {}, shots: {}, attachments: {}, rounds: {} }
  for (const item of doc.brief?.attachments ?? []) {
    const full = insideSubject(dir, item?.file)
    if (full && fs.existsSync(full)) assets.attachments[item.file] = dataUri(full)
  }
  if (!['scratchpad', 'researching'].includes(doc.stage)) {
    assets.placements = placeOnPlane(doc.references ?? [])
    for (const ref of doc.references ?? []) {
      for (const shot of ref.shots ?? []) assets.shots[shot.file] = dataUri(path.join(dir, shot.file))
    }
  }
  for (const round of doc.rounds ?? []) assets.rounds[round.n] = fs.readFileSync(path.join(dir, round.file), 'utf8')
  return assets
}

class Refused extends Error {}

/** One sync: validate, move attachments, embed the assets into the page, then merge into the document. */
export function sync (jsonPath) {
  const stem = path.basename(jsonPath, '.json')
  const base = path.dirname(jsonPath)
  const dir = path.join(base, stem)
  const pagePath = path.join(base, stem + '.html')
  const doc = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
  const work = JSON.parse(fs.readFileSync(path.join(dir, 'work.json'), 'utf8'))
  if (doc.run !== work.run) throw new StartedOver()
  const errors = validateWork(work, dir)
  if (!errors.length) {
    for (const round of work.rounds ?? []) {
      for (const problem of checkSelfContained(fs.readFileSync(path.join(dir, round.file), 'utf8'))) errors.push(`${round.file}: ${problem}`)
    }
  }
  if (errors.length) throw new Refused(errors.join('\n'))

  const moved = moveAttachments(doc, dir)
  const merged = mergeWork(moved, work) ?? moved
  const assets = buildAssets(merged, dir)
  const revision = assetRevision(assets)
  const final = { ...merged, assets: revision }
  const page = fs.readFileSync(pagePath, 'utf8')
  if (embeddedRevision(page) !== revision) writeAtomic(pagePath, embedAssets(page, { revision, ...assets, snapshot: final }))
  if (JSON.stringify(final) === JSON.stringify(doc)) return null
  writeAtomic(jsonPath, JSON.stringify(final, null, 2))
  return revision
}

const newRun = () => crypto.randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(6, '0').slice(0, 8)
const emptyAgentKeys = handled => ({ handled, progress: [], references: [], note: '', questions: null, rounds: [], problem: '' })

/** Opens a board: a new one, the saved one again, or a clean one after Start over. */
export function start (root, subject, fresh) {
  const base = workDir(path.resolve(root), TOOL.research)
  const dir = subjectDir(path.resolve(root), TOOL.research, subject)
  const jsonPath = path.join(base, subject + '.json')
  const pagePath = path.join(base, subject + '.html')
  const board = fs.readFileSync(BOARD, 'utf8')
  fs.mkdirSync(base, { recursive: true })
  if (!fs.existsSync(jsonPath)) {
    const run = newRun()
    fs.mkdirSync(dir, { recursive: true })
    writeAtomic(path.join(dir, 'work.json'), JSON.stringify({ run, ...emptyAgentKeys(0) }, null, 2))
    writeAtomic(pagePath, board)
    writeAtomic(jsonPath, JSON.stringify({
      version: 1, subject, run, stage: 'scratchpad', brief: { text: '', attachments: [] }, request: { n: 0 },
      ...emptyAgentKeys(0), votes: {}, answers: [], current: null, assets: '',
    }, null, 2))
  } else if (fresh) {
    // Start over: the page has already set a new run and emptied the owner's keys.
    const doc = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
    const handled = doc.request?.n ?? 0
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(dir, { recursive: true })
    writeAtomic(path.join(dir, 'work.json'), JSON.stringify({ run: doc.run, ...emptyAgentKeys(handled) }, null, 2))
    writeAtomic(pagePath, board)
    writeAtomic(jsonPath, JSON.stringify({ ...doc, ...emptyAgentKeys(handled), assets: '' }, null, 2))
  } else {
    // Resume. A plugin update changes the board, so a page copy from before it is replaced.
    const page = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, 'utf8') : ''
    if (withoutAssets(page) !== withoutAssets(board)) writeAtomic(pagePath, board)
    if (!fs.existsSync(path.join(dir, 'work.json'))) {
      const doc = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
      fs.mkdirSync(dir, { recursive: true })
      writeAtomic(path.join(dir, 'work.json'), JSON.stringify({ run: doc.run, ...emptyAgentKeys(doc.handled ?? 0) }, null, 2))
    }
  }
  sync(jsonPath)
  return { jsonPath, pagePath, dir }
}

function main (argv) {
  const command = argv[0]
  const arg = name => { const i = argv.indexOf(name); return i === -1 ? null : argv[i + 1] }
  const usage = message => { console.error(`${message}\n  research.mjs start --root <dir> --subject <slug> [--fresh]\n  research.mjs sync --json <subject.json>`); return 2 }
  try {
    if (command === 'start') {
      const root = arg('--root'), subject = arg('--subject')
      if (!root || !subject) return usage('start needs --root and --subject')
      if (!SLUG.test(subject)) return usage(`--subject "${subject}" must be 1 to 40 of a-z, 0-9 and -`)
      if (!fs.existsSync(root)) return usage(`--root ${root} does not exist`)
      const { jsonPath, pagePath, dir } = start(root, subject, argv.includes('--fresh'))
      console.log(`json ${jsonPath}\npage ${pagePath}\ndir ${dir}`)
      return 0
    }
    if (command === 'sync') {
      const jsonPath = arg('--json')
      if (!jsonPath) return usage('sync needs --json')
      if (!fs.existsSync(jsonPath)) return usage(`--json ${jsonPath} not found`)
      const revision = sync(path.resolve(jsonPath))
      console.log(revision ? `synced ${revision}` : 'unchanged')
      return 0
    }
    return usage(`unknown command "${command ?? ''}"`)
  } catch (error) {
    if (error instanceof StartedOver) { console.error(error.message); console.log('STARTED_OVER'); return 3 }
    if (error instanceof Refused) { console.error(error.message); return 1 }
    throw error
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2))
