import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const chunks = []
for await (const chunk of process.stdin) chunks.push(chunk)
let input
try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { process.exit(0) }
if (!input.session_id || !input.cwd) process.exit(0)

const server = fileURLToPath(new URL('../skills/review/assets/review-server.mjs', import.meta.url))
const scope = ['--all', '--session', input.session_id]
if (input.hook_event_name === 'Interrupt' || input.hook_event_name === 'SessionEnd') {
  spawnSync(process.execPath, [server, 'disarm', ...scope],
    { cwd: input.cwd, timeout: 2400, stdio: 'ignore' })
} else if (input.hook_event_name === 'Stop') {
  const check = input.stop_hook_active ? null : spawnSync(process.execPath,
    [server, 'unanswered', ...scope], { cwd: input.cwd, timeout: 5000, encoding: 'utf8' })
  const output = check?.status === 1
    ? { decision: 'block', reason: 'A Visual Stack review round is unanswered. Run the Review skill’s session-scoped unanswered check, then finish or reply to the claimed feedback.' }
    : {}
  console.log(JSON.stringify(output))
}
