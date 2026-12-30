import { fork } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { openCodexRpc } from './codex-rpc.mjs'

const serverPath = fileURLToPath(new URL('../assets/review-server.mjs', import.meta.url))
const hooksPath = fileURLToPath(new URL('../../../hooks/codex.json', import.meta.url))
const THREAD_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

export function localCodexSocket (socketPath) {
  if (!process.getuid) throw new Error('This host has no supported local Codex socket.')
  const dir = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
  const requested = socketPath ?? path.join(dir, 'app-server-control', 'app-server-control.sock')
  if (!path.isAbsolute(requested)) throw new Error('Use an absolute path for the local Codex socket.')
  const socket = fs.realpathSync(requested)
  const endpoint = fs.statSync(socket)
  const parent = fs.statSync(path.dirname(socket))
  if (!endpoint.isSocket() || endpoint.uid !== process.getuid() ||
      parent.uid !== process.getuid() || (parent.mode & 0o077)) {
    throw new Error('The local Codex socket is not in an owner-only directory.')
  }
  return socket
}

async function readThread (rpc, threadId, cwd) {
  const { thread } = await rpc.request('thread/read', { threadId, includeTurns: false })
  if (thread?.id !== threadId || !['idle', 'active'].includes(thread.status?.type)) {
    throw new Error('This App Server does not have the originating chat loaded. Use the owning local socket, or close the original session and reopen the thread with codex resume <thread> --remote unix:// in the same profile. Then restart the review.')
  }
  if (fs.realpathSync(thread.cwd) !== cwd) throw new Error('The chat has moved to a different project.')
  return thread.status
}

async function checkHooks (rpc, threadId) {
  const { data } = await rpc.request('hooks/list', { threadId })
  const hooks = data.flatMap(entry => entry.hooks)
  const lifecycle = new Set(hooks.filter(hook =>
    hook.enabled && hook.sourcePath === hooksPath && hook.handlerType === 'command' &&
    !hook.async && ['trusted', 'managed'].includes(hook.trustStatus))
    .map(hook => hook.eventName))
  if (!lifecycle.has('interrupt') || !lifecycle.has('sessionEnd')) {
    throw new Error('Trust the Visual Stack Interrupt and SessionEnd hooks in Codex before using native monitoring.')
  }
}

function connected (status) {
  return { type: 'check', ready: true, active: status.type === 'active' }
}

export async function runMonitor ({ threadId, cwd, connect, check, signal, log = console.log,
  pause = delay => sleep(delay, undefined, { signal }), now = Date.now }) {
  let rpc
  let started = false
  let lastToken
  let retryAt = 0
  let attempts = 0
  let linked = false
  try {
    while (!signal.aborted) {
      try {
        const connecting = !rpc
        if (connecting) rpc = await connect()
        const status = await readThread(rpc, threadId, cwd)
        if (connecting) await checkHooks(rpc, threadId)
        const { closed, error, token } = await check(connected(status))
        if (closed) {
          if (!started) throw new Error('The review is closed or its local server is unavailable.')
          return
        }
        if (error) throw new Error(error)
        started = true
        if (!linked) log('Native review monitor linked to this Codex chat.')
        linked = true
        if (token !== lastToken) { lastToken = token; retryAt = 0; attempts = 0 }
        if (token && !status.activeFlags?.length && now() >= retryAt &&
            (!attempts || status.type === 'idle')) {
          // Recheck the review lease immediately before sending. Repeated
          // notifications are hints for the same serialized claim.
          const confirmed = await check(connected(status))
          if (confirmed.closed || signal.aborted) return
          if (confirmed.error) throw new Error(confirmed.error)
          if (confirmed.token === token) {
            attempts++
            retryAt = now() + Math.min(15_000 * 2 ** Math.min(attempts - 1, 2), 60_000)
            await rpc.request('turn/start', {
              threadId,
              input: [],
              toolOutput: {
                namespace: 'vstack',
                name: 'review_feedback',
                output: `Feedback is waiting in your Visual Stack review (offer ${token}). Follow the Review skill’s Codex native notification instructions to check and claim the feedback.`,
              },
            })
          }
        }
      } catch (error) {
        rpc?.close()
        rpc = null
        if (signal.aborted) return
        if (!started) throw error
        const state = await check({ type: 'check', ready: false, active: false })
        if (state.closed) return
        if (state.error) throw new Error(state.error)
        if (linked) log(`Native review monitor unavailable: ${error.message}`)
        linked = false
        await pause(4000)
      }
      await pause(1200)
    }
  } catch (error) {
    if (!signal.aborted) throw error
  } finally {
    rpc?.close()
  }
}

function startReviewLink (subject, threadId) {
  const child = fork(serverPath, ['monitor', ...subject, '--session', threadId],
    { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
  let pending
  let ended = false
  const settle = value => {
    const resolve = pending
    pending = undefined
    resolve?.(value)
  }
  child.on('message', settle)
  child.on('error', () => { ended = true; settle({ closed: true }) })
  child.on('exit', () => { ended = true; settle({ closed: true }) })
  return {
    check: message => new Promise(resolve => {
      if (ended || !child.connected) { resolve({ closed: true }); return }
      pending = resolve
      child.send(message, error => { if (error) settle({ closed: true }) })
    }),
    close () { if (child.connected) child.disconnect() },
  }
}

async function main () {
  const args = process.argv.slice(2)
  const [trust, flag, subject, socketFlag, socketPath] = args
  const threadId = process.env.CODEX_THREAD_ID
  const validSocketOption = args.length === 3 || (args.length === 5 && socketFlag === '--socket' && socketPath)
  if (trust !== '--trust-review' || !['--file', '--name'].includes(flag) || !subject ||
      !validSocketOption || !THREAD_ID.test(threadId || '')) {
    throw new Error('Start from the owning local Codex chat with --trust-review and exactly one --file or --name, optionally followed by --socket <absolute-path>.')
  }
  const cwd = fs.realpathSync(process.cwd())
  const controller = new AbortController()
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => controller.abort())
  const link = startReviewLink([flag, subject], threadId)
  try {
    await runMonitor({ threadId, cwd, connect: () => openCodexRpc(localCodexSocket(socketPath)),
      check: link.check, signal: controller.signal })
  } finally {
    link.close()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`Native review monitor unavailable: ${error.message}\nUse the bounded watch in the Codex review adapter.`)
    process.exitCode = 1
  })
}
