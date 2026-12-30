import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { localCodexSocket, runMonitor } from '../hosts/codex-monitor.mjs'
import { openCodexRpc } from '../hosts/codex-rpc.mjs'

const cwd = fs.realpathSync(process.cwd())
const hookPath = fileURLToPath(new URL('../../../hooks/codex.json', import.meta.url))
const threadId = '01234567-0123-0123-0123-0123456789ab'
const installedHooks = ['interrupt', 'sessionEnd'].map(eventName => ({
  eventName, sourcePath: hookPath, enabled: true, handlerType: 'command',
  async: false, trustStatus: 'trusted',
}))

function frame (opcode, payload, final = true) {
  payload = Buffer.from(payload)
  if (payload.length < 126) return Buffer.concat([Buffer.from([(final ? 128 : 0) | opcode, payload.length]), payload])
  const header = Buffer.alloc(4)
  header[0] = (final ? 128 : 0) | opcode
  header[1] = 126
  header.writeUInt16BE(payload.length, 2)
  return Buffer.concat([header, payload])
}

const temp = fs.mkdtempSync(path.join(process.platform === 'win32' ? os.tmpdir() : '/tmp', 'vstk-'))
const socketPath = process.platform === 'win32'
  ? '\\\\.\\pipe\\' + path.basename(temp)
  : path.join(temp, 'rpc')
const requests = []
const sockets = new Set()
let status = { type: 'idle' }
const server = http.createServer()
server.on('upgrade', (request, socket) => {
  sockets.add(socket)
  socket.on('close', () => sockets.delete(socket))
  const key = createHash('sha1').update(request.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
    `Sec-WebSocket-Accept: ${key}\r\n\r\n`)
  let buffer = Buffer.alloc(0)
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk])
    while (buffer.length >= 6) {
      const extended = (buffer[1] & 127) === 126
      if (extended && buffer.length < 8) return
      const length = extended ? buffer.readUInt16BE(2) : buffer[1] & 127
      const offset = extended ? 4 : 2
      const start = offset + 4
      if (buffer.length < start + length) return
      assert.ok(buffer[1] & 128, 'client WebSocket frames are masked')
      const payload = Buffer.from(buffer.subarray(start, start + length))
      for (let i = 0; i < payload.length; i++) payload[i] ^= buffer[offset + i % 4]
      const opcode = buffer[0] & 15
      buffer = buffer.subarray(start + length)
      if (opcode === 10) continue
      const message = JSON.parse(payload)
      const { id, method, params } = message
      if (method === 'initialized') continue
      requests.push(message)
      const result = {
        initialize: {},
        'hooks/list': { data: [{ hooks: installedHooks }] },
        'thread/read': { thread: { id: threadId, cwd, status } },
        'turn/start': { turn: { id: 'turn-fixture' } },
      }[method]
      if (method === 'thread/read') assert.equal(params.includeTurns, false)
      const response = JSON.stringify({ id, result })
      const head = frame(1, response.slice(0, 9), false)
      const tail = frame(0, response.slice(9))
      socket.write(head.subarray(0, 1))
      socket.write(Buffer.concat([head.subarray(1), frame(9, 'ping'), tail]))
    }
  })
})

try {
  server.listen(socketPath)
  await once(server, 'listening')
  let connect = () => openCodexRpc(socketPath)
  if (process.getuid) {
    assert.throws(() => localCodexSocket('relative.sock'), /absolute path/)
    assert.throws(() => localCodexSocket(temp), /owner-only directory/)
    const selected = localCodexSocket(socketPath)
    assert.equal(selected, fs.realpathSync(socketPath))
    fs.chmodSync(temp, 0o750)
    try {
      assert.throws(() => localCodexSocket(socketPath), /owner-only directory/)
    } finally {
      fs.chmodSync(temp, 0o700)
    }
    connect = () => openCodexRpc(selected)
  }
  for (const initial of [{ type: 'idle' }, { type: 'active', activeFlags: [] }]) {
    status = initial
    const start = requests.length
    let checks = 0
    await runMonitor({
      cwd, threadId,
      connect,
      check: async () => ++checks < 4 ? { token: 'opaque-offer' } : { closed: true },
      signal: new AbortController().signal,
      pause: async () => {},
      log: () => {},
    })
    const sends = requests.slice(start).filter(event => event.method === 'turn/start')
    assert.equal(sends.length, 1, 'repeated checks do not duplicate this notification')
    assert.equal(sends[0].params.threadId, threadId)
    assert.deepEqual(sends[0].params.input, [])
    assert.equal(sends[0].params.toolOutput.name, 'review_feedback')
    assert.match(sends[0].params.toolOutput.output, /opaque-offer/)
  }
  status = { type: 'active', activeFlags: ['waitingOnApproval'] }
  const beforeBlocked = requests.length
  let checks = 0
  await runMonitor({
    cwd, threadId, connect,
    check: async () => ++checks === 1 ? { token: 'blocked-offer' } : { closed: true },
    signal: new AbortController().signal, pause: async () => {}, log: () => {},
  })
  assert.equal(requests.slice(beforeBlocked).some(event => event.method === 'turn/start'), false,
    'pending approval holds delivery')
  let clock = 0
  const attemptedAt = []
  const presence = []
  await runMonitor({
    cwd, threadId,
    connect: async () => ({
      request: async method => {
        if (method === 'hooks/list') return { data: [{ hooks: installedHooks }] }
        if (method === 'thread/read') return { thread: { id: threadId, cwd, status: { type: 'idle' } } }
        assert.equal(method, 'turn/start')
        attemptedAt.push(clock)
        if (attemptedAt.length === 1) throw new Error('Lost acknowledgement')
        return { turn: { id: 'retry' } }
      },
      close: () => {},
    }),
    check: async change => {
      presence.push(change.ready)
      return attemptedAt.length < 2 ? { token: 'saved-offer' } : { closed: true }
    },
    signal: new AbortController().signal,
    pause: async delay => { clock += delay },
    now: () => clock,
    log: () => {},
  })
  assert.equal(attemptedAt.length, 2, 'an ambiguous notification can be retried')
  assert.ok(attemptedAt[1] - attemptedAt[0] >= 15_000, 'retry leaves time for a claim')
  assert.ok(presence.includes(false), 'a lost connection drops linked presence')
  status = { type: 'notLoaded' }
  const beforeUnloaded = requests.length
  await assert.rejects(runMonitor({
    cwd, threadId, connect, check: () => assert.fail('monitor armed on the wrong daemon'),
    signal: new AbortController().signal, log: () => {},
  }), /does not have the originating chat loaded.*--remote unix:\/\//)
  assert.deepEqual(requests.slice(beforeUnloaded).map(event => event.method), ['initialize', 'thread/read'])
  status = { type: 'idle' }
  installedHooks[0].trustStatus = 'untrusted'
  await assert.rejects(runMonitor({
    cwd, threadId, connect, check: () => assert.fail('monitor armed without trust'),
    signal: new AbortController().signal, log: () => {},
  }), /Trust the Visual Stack/)
} finally {
  for (const socket of sockets) socket.destroy()
  if (server.listening) await new Promise(resolve => server.close(resolve))
  fs.rmSync(temp, { recursive: true, force: true })
}

console.log('Codex review monitor: ok')
