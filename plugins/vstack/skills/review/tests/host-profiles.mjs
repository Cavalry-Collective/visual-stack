#!/usr/bin/env node

import assert from 'node:assert/strict'

import {
  listHosts,
  loadHost,
  resolveHostId,
  withHost,
} from '../../../lib/host.mjs'

assert.deepEqual(listHosts(), ['claude', 'codex', 'grok'])

const codex = loadHost('CODEX')
assert.equal(codex.id, 'codex')
assert.equal(codex.name, 'Codex')
assert.deepEqual(codex.capabilities, {
  share: 'copy',
  watch: 'pull',
  turnGate: true,
  browser: true,
  subagents: false,
  reviewSubagents: true,
  updateDetect: 'codex-install',
})
assert.equal(resolveHostId({ host: ' CODEX ' }), 'codex')

const html = withHost('<!doctype html><html><head><title>Host test</title></head></html>', codex)
assert.match(html, /window\.__VSTACK_HOST__=/)
assert.match(html, /"id":"codex"/)
assert.match(html, /"name":"Codex"/)

/* Every profile conforms to contracts/host.schema.json. loadHost checks only
   the top-level keys, so the schema's shape is enforced here — nowhere else
   validates it, and an off-enum updateDetect would otherwise silently show no
   banner, which reads exactly like having nothing to report. */
for (const id of listHosts()) {
  const p = loadHost(id)
  const where = `host-profiles/${id}.json`
  assert.deepEqual(Object.keys(p).filter(k => !['id', 'name', 'capabilities', 'install', 'effortLevels'].includes(k)), [],
    `${where}: unknown top-level keys`)
  assert.match(p.id, /^[a-z][a-z0-9-]*$/, `${where}: id pattern`)
  assert.equal(p.id, id, `${where}: id matches filename`)
  assert.ok(p.name.length >= 1, `${where}: name`)
  const c = p.capabilities
  assert.deepEqual(Object.keys(c).filter(k => k !== 'reviewSubagents').sort(), ['browser', 'share', 'subagents', 'turnGate', 'updateDetect', 'watch'],
    `${where}: capabilities keys`)
  assert.ok(['artifact', 'copy', 'none'].includes(c.share), `${where}: share enum`)
  assert.ok(['stream', 'pull'].includes(c.watch), `${where}: watch enum`)
  assert.equal(typeof c.turnGate, 'boolean', `${where}: turnGate`)
  assert.equal(typeof c.browser, 'boolean', `${where}: browser`)
  assert.equal(typeof c.subagents, 'boolean', `${where}: subagents`)
  if ('reviewSubagents' in c) assert.equal(typeof c.reviewSubagents, 'boolean', `${where}: reviewSubagents`)
  assert.ok(['claude-install', 'codex-install', 'none'].includes(c.updateDetect), `${where}: updateDetect enum`)
  if (p.install) {
    assert.deepEqual(Object.keys(p.install).filter(k => !['howLead', 'commands', 'auto'].includes(k)), [],
      `${where}: unknown install keys`)
    assert.ok((p.install.commands || []).every(x => typeof x === 'string'), `${where}: install.commands`)
  }
  /* A Host that detects an update has to be able to say how to take it. The
     fallback wording in update-check.mjs is Claude Code's slash commands, and
     printing those to anyone else is worse than saying nothing. */
  /* Effort levels name a model for each of low, medium and high, or are absent. */
  if (p.effortLevels) {
    assert.deepEqual(Object.keys(p.effortLevels).sort(), ['high', 'low', 'medium'], `${where}: effortLevels keys`)
    for (const [name, run] of Object.entries(p.effortLevels)) {
      assert.deepEqual(Object.keys(run).sort(), ['effort', 'model', 'modelName'], `${where}: effortLevels.${name} keys`)
      assert.ok(run.model && run.modelName, `${where}: effortLevels.${name} names a model`)
      assert.ok(['low', 'medium', 'high'].includes(run.effort), `${where}: effortLevels.${name}.effort enum`)
    }
  }
  if (c.updateDetect !== 'none') {
    assert.ok(p.install?.commands?.length, `${where}: updateDetect without install.commands`)
  }
}

console.log('host profiles: ok')
