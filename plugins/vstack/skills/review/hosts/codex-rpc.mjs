import { createHash, randomBytes } from 'node:crypto'
import http from 'node:http'

const MAX_MESSAGE = 1024 * 1024
const TIMEOUT = 4000

// App Server's Unix socket uses WebSocket framing even though it has no TCP listener.
function clientFrame (opcode, payload) {
  const mask = randomBytes(4)
  const extended = payload.length >= 126
  const header = Buffer.alloc(extended ? 8 : 6)
  header[0] = 0x80 | opcode
  header[1] = 0x80 | (extended ? 126 : payload.length)
  if (extended) header.writeUInt16BE(payload.length, 2)
  mask.copy(header, header.length - 4)
  const masked = Buffer.from(payload)
  for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i % 4]
  return Buffer.concat([header, masked])
}

function openSocket (socketPath) {
  return new Promise((resolve, reject) => {
    const key = randomBytes(16).toString('base64')
    const expected = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    const request = http.get({
      socketPath,
      path: '/',
      agent: false,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': key, 'Sec-WebSocket-Version': '13' },
    })
    const deadline = setTimeout(() => request.destroy(new Error('App Server connection timed out')), TIMEOUT)
    request.on('error', error => { clearTimeout(deadline); reject(error) })
    request.on('response', response => {
      clearTimeout(deadline)
      response.destroy()
      reject(new Error('App Server declined the local WebSocket'))
    })
    request.on('upgrade', (response, socket, head) => {
      clearTimeout(deadline)
      if (response.statusCode !== 101 || response.headers['sec-websocket-accept'] !== expected) {
        socket.destroy()
        reject(new Error('App Server sent an invalid WebSocket upgrade'))
        return
      }
      resolve({ socket, head })
    })
  })
}

export async function openCodexRpc (socketPath) {
  const { socket, head } = await openSocket(socketPath)
  let input = Buffer.alloc(0)
  let fragments = []
  let fragmentLength = 0
  let nextId = 0
  let pending = null

  function close (error = new Error('App Server connection closed')) {
    if (pending) {
      const request = pending
      pending = null
      clearTimeout(request.timer)
      request.reject(error)
    }
    socket.destroy()
  }

  function receive (chunk) {
    input = Buffer.concat([input, chunk])
    while (input.length >= 2) {
      const [flags, size] = input
      const opcode = flags & 0x0f
      const final = (flags & 0x80) !== 0
      const lengthFlag = size & 0x7f
      const offset = lengthFlag < 126 ? 2 : lengthFlag === 126 ? 4 : 10
      if (input.length < offset) return
      const length = lengthFlag < 126 ? lengthFlag : lengthFlag === 126
        ? input.readUInt16BE(2)
        : Number(input.readBigUInt64BE(2))
      if ((flags & 0x70) || (size & 0x80) || length > MAX_MESSAGE ||
          (opcode >= 8 && (!final || length > 125))) {
        close(new Error('App Server sent an invalid WebSocket frame'))
        return
      }
      if (input.length < offset + length) return
      const payload = input.subarray(offset, offset + length)
      input = input.subarray(offset + length)
      if (opcode === 8) { close(); return }
      if (opcode === 9) { socket.write(clientFrame(10, payload)); continue }
      if (opcode === 10) continue
      if ((opcode === 1 && fragments.length) || (opcode === 0 && !fragments.length) ||
          (opcode !== 1 && opcode !== 0) || fragmentLength + length > MAX_MESSAGE) {
        close(new Error('App Server sent an invalid WebSocket message'))
        return
      }
      fragments.push(payload)
      fragmentLength += length
      if (!final) continue
      let message
      try {
        message = JSON.parse(Buffer.concat(fragments, fragmentLength).toString('utf8'))
      } catch {
        close(new Error('App Server sent invalid JSON'))
        return
      }
      fragments = []
      fragmentLength = 0
      if (!pending || message?.id !== pending.id) continue
      const request = pending
      pending = null
      clearTimeout(request.timer)
      if (message.error) request.reject(new Error(`App Server rejected ${request.method} (${message.error.code})`))
      else request.resolve(message.result)
    }
  }

  function send (message) {
    if (socket.destroyed) throw new Error('App Server connection closed')
    socket.write(clientFrame(1, Buffer.from(JSON.stringify(message))))
  }

  function request (method, params) {
    return new Promise((resolve, reject) => {
      if (pending) { reject(new Error('An App Server request is already pending')); return }
      const id = ++nextId
      const timer = setTimeout(() => close(new Error(`App Server ${method} timed out`)), TIMEOUT)
      pending = { id, method, resolve, reject, timer }
      try { send({ id, method, params }) } catch (error) { close(error) }
    })
  }

  socket.on('data', receive)
  socket.on('error', close)
  socket.on('close', () => close())
  if (head.length) receive(head)
  try {
    await request('initialize', { clientInfo: { name: 'vstack-review', version: '1' } })
    send({ method: 'initialized' })
  } catch (error) {
    close()
    throw error
  }
  return { request, close }
}
