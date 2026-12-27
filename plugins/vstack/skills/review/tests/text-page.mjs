/**
 * The text page: what counts as text, how two versions compare, and that every
 * run of words carries its true place in the file.
 *
 *   node plugins/vstack/skills/review/tests/text-page.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { compareLines, compareWords, isTextFile, linesOf, renderTextPage } from '../assets/text-page.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vstack-text-page-'))
const write = (name, body) => { const file = path.join(temp, name); fs.writeFileSync(file, body); return file }
const kinds = (before, after) => compareLines(before, after).map(row => row.kind + (row.moved ? ' moved' : ''))

try {
  /* What is reviewed as text is decided by the content, not by a list of types. */
  for (const name of ['draft.md', 'notes', 'letter.txt', 'data.csv', 'script.py']) assert.equal(isTextFile(write(name, 'Words\n')), true, name)
  for (const name of ['page.html', 'page.HTM', 'icon.svg']) assert.equal(isTextFile(write(name, '<p>Words')), false, name)
  assert.equal(isTextFile(write('photo.bin', Buffer.from([1, 0, 2]))), false, 'binary content is not text')
  assert.equal(isTextFile(write('empty.txt', '')), true)

  assert.deepEqual(linesOf('\uFEFFone\r\ntwo\n\nthree\n'), ['one', 'two', '', 'three'])

  /* Lines */
  assert.deepEqual(kinds(['a', 'b'], ['a', 'b']), ['same', 'same'])
  assert.deepEqual(kinds(['Keep this line'], ['Keep this line', '', 'A new one']), ['same', 'added', 'added'])
  assert.deepEqual(kinds(['Send the report on Friday'], ['Send the report on Monday']), ['edited'])
  assert.deepEqual(kinds(['Completely different words here'], ['Nothing shared at all']), ['replaced'])
  const paragraph = 'Managers will get a weekly summary every Monday.'
  assert.deepEqual(kinds([paragraph, 'One stays', 'Two stays'], ['One stays', 'Two stays', paragraph]),
    ['gone moved', 'same', 'same', 'added moved'])

  /* However two texts differ, the rows rebuild both, in order. */
  let seed = 7
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
  const sentence = () => Array.from({ length: 1 + random(6) }, () => ['red', 'blue', 'the', 'a', 'cat', 'sat', ''][random(7)]).join(' ')
  for (let round = 0; round < 400; round++) {
    const before = Array.from({ length: random(9) }, sentence)
    const after = before.flatMap(line => [[line], [], [sentence()], [line, sentence()]][random(4)])
    const rows = compareLines(before, after)
    assert.deepEqual(rows.map(row => row.before).filter(i => i !== null), before.map((_, i) => i))
    assert.deepEqual(rows.map(row => row.after).filter(i => i !== null), after.map((_, i) => i))
  }

  /* Words */
  for (const [before, after] of [['each team thought another team had replied', 'each team assumed another had replied'],
    ['You will appear', 'You appears'], ['', 'new'], ['我们明天开会', '我们今天开会'], ['a  b', 'a b']]) {
    const runs = compareWords(before, after)
    assert.equal(runs.filter(part => part.kind !== 'added').map(part => part.text).join(''), before)
    assert.equal(runs.filter(part => part.kind !== 'gone').map(part => part.text).join(''), after)
    for (const part of runs) {
      if (part.kind !== 'added') assert.equal(before.slice(part.before, part.before + part.text.length), part.text)
      if (part.kind !== 'gone') assert.equal(after.slice(part.after, part.after + part.text.length), part.text)
    }
  }
  const said = (before, after) => compareWords(before, after).map(part => `${part.kind}:${part.text}`)
  assert.deepEqual(said('Starting Monday, nobody waits', 'From 1 February, nobody waits'),
    ['gone:Starting Monday', 'added:From 1 February', 'same:, nobody waits'], 'edits side by side read as one')
  assert.deepEqual(said('Send the long report today', 'Send a long report now'),
    ['same:Send ', 'gone:the', 'added:a', 'same: long report ', 'gone:today', 'added:now'], 'words worth keeping stay')
  assert.ok(compareWords('我们明天开会', '我们今天开会').some(part => part.kind === 'same'), 'unspaced scripts compare by character')

  /* The page */
  const clean = renderTextPage({ text: 'One\n\n<b>&"Two"\n', title: '<draft>' })
  assert.match(clean, /<title>&lt;draft&gt;<\/title>/)
  assert.match(clean, /data-after="3:0">&lt;b&gt;&amp;&quot;Two&quot;</, 'text is shown as written, at its line in the file')
  assert.match(renderTextPage({ text: 'One', title: 't', look: 'split' }), /data-look="clean"/, 'nothing to compare with shows the text alone')
  const unified = renderTextPage({ text: 'Send it on Monday morning', against: 'Send it on Friday morning', title: 't', look: 'unified' })
  assert.match(unified, /class="run gone" data-before="1:11">Friday</)
  assert.match(unified, /class="run added" data-after="1:11">Monday</)
  assert.match(unified, /data-before="1:0" data-after="1:0">Send it on </)
  const split = renderTextPage({ text: 'One\nTwo new words', against: 'One', title: 't', look: 'split' })
  assert.equal(split.match(/<div class="void">/g).length, 1, 'a line on one side leaves its place empty on the other')
  const moved = renderTextPage({ text: `One\nTwo\n${paragraph}`, against: `${paragraph}\nOne\nTwo`, title: 't', look: 'unified' })
  assert.equal(moved.match(/ data-change/g).length, 1, 'a move is one change')

  /* Writing gets long. A page that hangs is worse than a rough comparison. */
  const long = Array.from({ length: 4000 }, (_, i) => `Line ${i} of a long document with some words in it`)
  const started = Date.now()
  renderTextPage({ text: long.map(line => line + ' now').join('\n'), against: long.join('\n'), title: 't', look: 'split' })
  assert.ok(Date.now() - started < 5000, 'a wholesale rewrite of 4,000 lines still renders promptly')

  /* The engine keeps each version as the text it was, whatever the file is called. */
  const cli = (script, ...argv) => spawnSync(process.execPath, [path.resolve(HERE, '../assets', script), ...argv], { encoding: 'utf8', cwd: temp })
  const letter = write('letter.md', 'Dear all\n')
  assert.equal(cli('review-server.mjs', 'publish', '--file', letter, '--label', 'One').status, 0)
  fs.writeFileSync(letter, 'Dear team\n')
  assert.equal(cli('review-server.mjs', 'publish', '--file', letter, '--label', 'Two').status, 0)
  const kept = version => fs.readFileSync(path.join(temp, '.vstack/local/review/letter.md/versions', `v${version}.txt`), 'utf8')
  assert.deepEqual([kept(1), kept(2)], ['Dear all\n', 'Dear team\n'])
  const bundle = cli('bundle-artifact.mjs', '--file', letter, '--out', path.join(temp, 'out.html'))
  assert.notEqual(bundle.status, 0, 'writing is sent as the file it is')
  assert.match(bundle.stderr, /send the file itself/)
} finally { fs.rmSync(temp, { recursive: true, force: true }) }

console.log('PASS text page')
