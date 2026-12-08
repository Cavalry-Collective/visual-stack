/*
 * The agent, mocked. The protocol never sees a model: the agent's whole
 * surface is the CLI plus edits to the page, so these functions are a complete
 * stand-in for Claude or Codex. Only the @agent-tagged scenarios put a real
 * session behind the loop.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** One tick: block until there is something to hand over, take it, and exit. */
export function takeDelivery (world) {
  const run = world.cli('watch', ...world.subjectArgs())
  assert.match(run.stdout, /REVIEW/, `expected a delivery, got:\n${run.stdout}${run.stderr}`)
  world.lastDelivery = run.stdout
  return run.stdout
}

export function closeAndPublish (world, notes, label, summary) {
  const ids = notes.map(note => world.idFor(note)).join(',')
  const args = ['publish', ...world.subjectArgs(), '--close', ids]
  if (label) args.push('--label', label)
  if (summary) args.push('--summary', summary)
  return world.cli(...args)
}

/** A question the reviewer answers by picking, with one option recommended. */
export function askWithOptions (world, note, text, options, recommend) {
  const argv = ['reply', ...world.subjectArgs(), '--comment', world.idFor(note), '--text', text]
  for (const option of options) argv.push('--option', option)
  if (recommend) argv.push('--recommend', String(recommend))
  const run = world.cli(...argv)
  assert.equal(run.status, 0, run.stderr)
  return run
}

export function reply (world, note, text) {
  const run = world.cli('reply', ...world.subjectArgs(), '--comment', world.idFor(note), '--text', text)
  assert.equal(run.status, 0, run.stderr)
}

export function unanswered (world) {
  return world.cli('unanswered', '--all')
}

/* Research: the agent writes its results to work.json and runs `sync`, which
   is the whole of a real session's surface on the board. */
const RESEARCH = fileURLToPath(new URL('../../plugins/vstack/skills/research/assets/research.mjs', import.meta.url))

export function researchWork (world) {
  return JSON.parse(fs.readFileSync(path.join(world.researchDir, 'work.json'), 'utf8'))
}

/** Merges a patch into work.json, the way the agent edits it. */
export function writeWork (world, patch) {
  const work = { ...researchWork(world), ...patch }
  fs.writeFileSync(path.join(world.researchDir, 'work.json'), JSON.stringify(work, null, 2))
  return work
}

export function sync (world) {
  const run = spawnSync(process.execPath, [RESEARCH, 'sync', '--json', world.answersFile], { encoding: 'utf8' })
  return { status: run.status, stdout: run.stdout, stderr: run.stderr }
}

export function startFresh (world) {
  const run = spawnSync(process.execPath, [RESEARCH, 'start', '--root', world.temp, '--subject', path.basename(world.researchDir), '--fresh'], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
}

// One pixel, so a screenshot fixture costs nothing and ships nowhere.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/** Writes a tiny PNG into the subject folder and returns its path relative to it. */
export function screenshotFixture (world, name) {
  const file = path.join('shots', name)
  fs.mkdirSync(path.join(world.researchDir, 'shots'), { recursive: true })
  fs.writeFileSync(path.join(world.researchDir, file), PIXEL)
  return file
}
