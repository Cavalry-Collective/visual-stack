/**
 * text-page.mjs — any text file, as the page the review workspace frames.
 *
 * The workspace annotates an HTML document. Writing is not one, so this turns
 * the exact characters of a file into one: a row per line, every run of words
 * carrying the line and column it came from. That address is what a comment on
 * text is stored against, so the same comment draws in every view and the agent
 * is told a place in the file rather than a place on a screen.
 *
 * Three looks, one renderer: `clean` shows a version alone, `unified` shows what
 * changed since another version in one text, `split` puts the two side by side.
 *
 * Pure: strings in, a string out. Node >= 18, standard library only.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TOKENS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../lib/shell/tokens.css')

const PAGE_FILE = /\.(html?|xhtml|svg)$/i
const SNIFF_BYTES = 8000

/** Whether a file is reviewed as text. A page is reviewed as a page, and a NUL
    byte is what separates a picture or an archive from writing. */
export function isTextFile (file) {
  if (PAGE_FILE.test(file)) return false
  const handle = fs.openSync(file, 'r')
  try {
    const head = Buffer.alloc(SNIFF_BYTES)
    return !head.subarray(0, fs.readSync(handle, head, 0, SNIFF_BYTES, 0)).includes(0)
  } finally { fs.closeSync(handle) }
}

export const LOOKS = ['clean', 'unified', 'split']

/** The lines a reader sees. A file's closing newline ends its last line rather
    than starting an empty one. */
export function linesOf (text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  if (lines.length > 1 && lines.at(-1) === '') lines.pop()
  return lines
}

/* ───────────────────────────── comparing ───────────────────────────── */

/* The table behind an exact comparison grows with the product of the two sides.
   Past this the middle is called replaced instead of holding up the page. */
const TABLE_LIMIT = 9e6

/** The steps from one list to the other: `[kind, indexBefore, indexAfter]`. */
function steps (before, after) {
  let head = 0
  while (head < before.length && head < after.length && before[head] === after[head]) head++
  let tail = 0
  while (tail < before.length - head && tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++
  const rows = before.length - head - tail, columns = after.length - head - tail
  const out = []
  for (let i = 0; i < head; i++) out.push(['same', i, i])

  let i = 0, j = 0
  if (rows * columns <= TABLE_LIMIT) {
    const width = columns + 1
    const longest = new Uint32Array((rows + 1) * width)
    for (let r = rows - 1; r >= 0; r--) {
      for (let c = columns - 1; c >= 0; c--) {
        longest[r * width + c] = before[head + r] === after[head + c]
          ? longest[(r + 1) * width + c + 1] + 1
          : Math.max(longest[(r + 1) * width + c], longest[r * width + c + 1])
      }
    }
    while (i < rows && j < columns) {
      if (before[head + i] === after[head + j]) out.push(['same', head + i++, head + j++])
      else if (longest[(i + 1) * width + j] >= longest[i * width + j + 1]) out.push(['gone', head + i++, null])
      else out.push(['added', null, head + j++])
    }
  }
  while (i < rows) out.push(['gone', head + i++, null])
  while (j < columns) out.push(['added', null, head + j++])

  for (let k = tail; k > 0; k--) out.push(['same', before.length - k, after.length - k])
  return out
}

const wordsIn = line => line.match(/\s+|[\p{L}\p{N}\p{M}]+|[^\s\p{L}\p{N}\p{M}]/gu) || []
/* Scripts written without spaces read as one long word above, so they are
   compared by character instead. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u
const partsOf = line => wordsIn(line).flatMap(word => UNSPACED.test(word) ? [...word] : [word])

/** How much two lines read as the same line edited, 0 to 1. */
const EDITED = 0.42
function likeness (before, after) {
  const a = new Set(partsOf(before).filter(part => part.trim()))
  const b = new Set(partsOf(after).filter(part => part.trim()))
  let shared = 0
  for (const part of a) if (b.has(part)) shared++
  return a.size + b.size ? 2 * shared / (a.size + b.size) : 0
}

/* Pairing asks how alike each line taken out is to each line put in. A wholesale
   rewrite has nothing to pair, and asking anyway is what would be slow. */
const PAIR_LIMIT = 4000
/* A short line repeats by chance; a long one that turns up elsewhere was moved. */
const MOVED_LENGTH = 24

/**
 * Two versions as rows, each naming the line it shows on either side:
 *   same      on both sides, unchanged
 *   edited    the same line with words changed
 *   replaced  one line standing where a different one stood
 *   gone / added   on one side only
 *   moved     the same words, taken out here and put in there
 */
export function compareLines (before, after) {
  const rows = []
  let gone = [], added = []
  const settle = () => {
    // Blank lines carry no words, so they never stand in for one that does.
    const goneWords = gone.filter(i => before[i].trim()), addedWords = added.filter(i => after[i].trim())
    const pairs = new Map()
    if (goneWords.length * addedWords.length <= PAIR_LIMIT) {
      let from = 0
      for (const i of goneWords) {
        const hit = addedWords.findIndex((j, k) => k >= from && likeness(before[i], after[j]) > EDITED)
        if (hit >= 0) { pairs.set(addedWords[hit], i); from = hit + 1 }
      }
    }
    const paired = new Set(pairs.values())
    let g = 0
    const upTo = stop => { while (g < gone.length && gone[g] !== stop) rows.push({ kind: 'gone', before: gone[g++], after: null }) }
    for (const j of added) {
      if (!pairs.has(j)) { rows.push({ kind: 'added', before: null, after: j }); continue }
      const i = pairs.get(j)
      upTo(i)
      rows.push({ kind: 'edited', before: i, after: j })
      g++
    }
    while (g < gone.length) {
      if (!paired.has(gone[g])) rows.push({ kind: 'gone', before: gone[g], after: null })
      g++
    }
    gone = []; added = []
  }
  for (const [kind, i, j] of steps(before, after)) {
    if (kind === 'gone') gone.push(i)
    else if (kind === 'added') added.push(j)
    else { settle(); rows.push({ kind: 'same', before: i, after: j }) }
  }
  settle()
  return standInPlace(markMoved(rows, before, after))
}

function markMoved (rows, before, after) {
  const takenOut = new Map()
  for (const row of rows) {
    if (row.kind !== 'gone' || before[row.before].trim().length < MOVED_LENGTH) continue
    const words = before[row.before].trim()
    takenOut.set(words, [...(takenOut.get(words) || []), row])
  }
  for (const row of rows) {
    if (row.kind !== 'added') continue
    const source = takenOut.get(after[row.after].trim())?.shift()
    if (source) source.moved = row.moved = true
  }
  return rows
}

/** One line out and one line in, next to each other, is a line rewritten past
    recognition. It is one change, and side by side it takes one row. */
function standInPlace (rows) {
  const out = []
  for (const row of rows) {
    const last = out.at(-1)
    const oneEach = last && !last.moved && !row.moved &&
      ((last.kind === 'gone' && row.kind === 'added') || (last.kind === 'added' && row.kind === 'gone'))
    if (!oneEach) { out.push(row); continue }
    out[out.length - 1] = { kind: 'replaced', before: last.before ?? row.before, after: last.after ?? row.after }
  }
  return out
}

/** What changed between two lines: the stretches that stayed, with one edit
    between each pair. Words left standing between two edits longer than they are
    join them, so a rewritten sentence reads as one edit, not as scattered words. */
function editsOf (before, after) {
  const a = partsOf(before), b = partsOf(after)
  const same = [''], edits = []
  for (const [kind, i, j] of steps(a, b)) {
    if (kind === 'same') { same[same.length - 1] += a[i]; continue }
    if (!edits.length || same.at(-1)) { edits.push({ gone: '', added: '' }); same.push('') }
    edits.at(-1)[kind] += kind === 'added' ? b[j] : a[i]
  }

  const size = edit => Math.max(edit.gone.length, edit.added.length)
  for (let k = 1; k < edits.length;) {
    const left = edits[k - 1], right = edits[k], kept = same[k]
    if (kept.length > Math.min(size(left), size(right))) { k++; continue }
    edits.splice(k - 1, 2, { gone: left.gone + kept + right.gone, added: left.added + kept + right.added })
    same.splice(k, 1)
    k = Math.max(1, k - 1)
  }
  return { same, edits }
}

/** One edited line as runs of words, each with its column on both sides. */
export function compareWords (before, after) {
  const { same, edits } = editsOf(before, after)
  const runs = []
  let beforeAt = 0, afterAt = 0
  const put = (kind, text) => {
    if (!text) return
    runs.push({ kind, text, before: beforeAt, after: afterAt })
    if (kind !== 'added') beforeAt += text.length
    if (kind !== 'gone') afterAt += text.length
  }
  same.forEach((text, k) => {
    put('same', text)
    put('gone', edits[k]?.gone)
    put('added', edits[k]?.added)
  })
  return runs
}

/* ───────────────────────────── the page ───────────────────────────── */

const escapeHtml = value => String(value).replace(/[&<>"]/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** A run of words that knows where it is: `line:column`, both as the file
    counts them, on the side or sides it belongs to. */
function run (text, { before, after, kind }) {
  const address = (name, at) => at ? ` data-${name}="${at[0] + 1}:${at[1]}"` : ''
  return `<span class="run${kind ? ' ' + kind : ''}"${address('before', before)}${address('after', after)}>${escapeHtml(text)}</span>`
}

const isHeading = line => /^#{1,6}\s/.test(line)
const cell = (html, side, index, line) =>
  `<div class="line${isHeading(line) ? ' heading' : ''}" data-side="${side}" data-line="${index + 1}">${html}</div>`
const gutter = (mark, changed) => `<span class="gutter${changed ? ' changed' : ''}" aria-hidden="true">${mark}</span>`
const movedNote = label => `<span class="moved">${escapeHtml(label)}</span>`

const EMPTY = '<span class="gutter"></span><div class="void"></div>'

/** Which rows a reader steps through. A line that moved is one change, told
    where it arrived, and a blank line coming or going is none. */
const counts = (row, before, after) => row.kind !== 'same' && !(row.moved && row.kind === 'gone') &&
  !!((row.before !== null && before[row.before].trim()) || (row.after !== null && after[row.after].trim()))

function cleanRows (lines) {
  return lines.map((line, i) =>
    `<div class="row${line.trim() ? '' : ' blank'}">${gutter(line.trim() ? i + 1 : '')}${cell(run(line, { after: [i, 0] }), 'after', i, line)}</div>`).join('')
}

function comparedRows (before, after, look, words) {
  return compareLines(before, after).map(row => {
    const { kind, before: b, after: a } = row
    const was = b === null ? '' : before[b], is = a === null ? '' : after[a]
    const change = counts(row, before, after) ? ' data-change' : ''
    const blank = !was.trim() && !is.trim() ? ' blank' : ''
    const parts = kind === 'edited' ? compareWords(was, is) : null
    const wasTone = kind === 'replaced' || (kind === 'gone' && !row.moved) ? 'gone' : ''
    const isTone = kind === 'replaced' || (kind === 'added' && !row.moved) ? 'added' : ''

    if (look === 'split') {
      const left = b === null ? EMPTY : gutter(blank ? '' : b + 1) + cell(
        (row.moved ? movedNote(words.movedFrom) : '') + (parts
          ? parts.filter(part => part.kind !== 'added').map(part => run(part.text, { before: [b, part.before], kind: part.kind === 'gone' ? 'gone' : '' })).join('')
          : run(was, { before: [b, 0], kind: wasTone })), 'before', b, was)
      const right = a === null ? EMPTY : gutter(blank ? '' : a + 1) + cell(
        (row.moved ? movedNote(words.movedTo) : '') + (parts
          ? parts.filter(part => part.kind !== 'gone').map(part => run(part.text, { after: [a, part.after], kind: part.kind === 'added' ? 'added' : '' })).join('')
          : run(is, { after: [a, 0], kind: isTone })), 'after', a, is)
      return `<div class="row${blank}"${change}>${left}${right}</div>`
    }

    const single = (mark, html, side, index, line, step = change) =>
      `<div class="row${blank}"${step}>${gutter(blank ? '' : mark, kind !== 'same')}${cell(html, side, index, line)}</div>`
    if (kind === 'same') return single(a + 1, run(is, { before: [b, 0], after: [a, 0] }), 'after', a, is)
    if (kind === 'gone') return single('−', (row.moved ? movedNote(words.movedFrom) : '') + run(was, { before: [b, 0], kind: 'gone' }), 'before', b, was)
    if (kind === 'added') return single('+', (row.moved ? movedNote(words.movedTo) : '') + run(is, { after: [a, 0], kind: isTone }), 'after', a, is)
    if (kind === 'replaced') {
      return single('−', run(was, { before: [b, 0], kind: 'gone' }), 'before', b, was) +
        single('+', run(is, { after: [a, 0], kind: 'added' }), 'after', a, is, '')
    }
    return single('~', parts.map(part => run(part.text, {
      before: part.kind === 'added' ? null : [b, part.before],
      after: part.kind === 'gone' ? null : [a, part.after],
      kind: part.kind === 'same' ? '' : part.kind,
    })).join(''), 'after', a, is)
  }).join('')
}

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:var(--surface);color:var(--ink);font:400 16px/1.85 var(--font)}
/* What the agent changed is a tone behind the words. Lines and numbers belong to
   the reviewer's marks, so the two never read as each other. */
:root{--added:color-mix(in srgb,var(--ok) 17%,transparent);--gone:color-mix(in srgb,var(--brand) 17%,transparent)}
main{padding:18px 22px 72px 0}
.row{display:grid;grid-template-columns:44px minmax(0,1fr)}
main[data-look=split] .row{grid-template-columns:44px minmax(0,1fr) 44px minmax(0,1fr)}
main[data-look=split] .row>:nth-child(3){border-left:1px solid var(--line)}
.row.blank{min-height:12px}
.row.blank .line{height:12px;overflow:hidden}
.gutter{font:500 11px/30px var(--mono);color:var(--ink-3);text-align:center;user-select:none;-webkit-user-select:none}
.gutter.changed{color:var(--ink);font-weight:700}
.line{padding:0 10px;white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4}
/* The page fills its space; a line of prose still ends where it is easy to read. */
main:not([data-look=split]) .line{max-width:92ch}
.heading{font-weight:650}
.void{margin:0 10px;border-radius:3px;background:repeating-linear-gradient(135deg,var(--surface-2) 0 6px,transparent 6px 12px)}
.row.blank .void{background:none}
.added{background:var(--added);text-decoration:underline;text-decoration-color:var(--ok);text-decoration-thickness:1px;text-underline-offset:4px}
.gone{background:var(--gone);color:var(--ink-2)}
.moved{display:block;font:600 11px/1.4 var(--font);color:var(--ink-3);user-select:none;-webkit-user-select:none}
.row.current{box-shadow:inset 3px 0 var(--ink)}
@media (max-width:720px){main{padding-right:8px}.row{grid-template-columns:34px minmax(0,1fr)}}
`

const WORDS = {
  en: { movedFrom: 'Moved from here', movedTo: 'Moved to here' },
  zh: { movedFrom: '从这里移走', movedTo: '移到这里' },
}

/**
 * One version of a text as a whole document. `against` is the earlier version to
 * compare with; without one there is nothing to compare and every look is clean.
 */
export function renderTextPage ({ text, title, against = null, look = 'clean', language = 'en' }) {
  const lines = linesOf(text)
  const shown = against === null || !LOOKS.includes(look) ? 'clean' : look
  const words = WORDS[language] || WORDS.en
  const rows = shown === 'clean' ? cleanRows(lines) : comparedRows(linesOf(against), lines, shown, words)
  return `<!doctype html>
<html lang="${words === WORDS.zh ? 'zh-CN' : 'en'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${fs.readFileSync(TOKENS, 'utf8')}${STYLE}</style></head>
<body><main data-look="${shown}">${rows}</main></body></html>
`
}
