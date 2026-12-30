# Host adapter: Codex

Implements [contracts/host.md](../../../contracts/host.md) for **Codex**.
Profile: `plugins/vstack/host-profiles/codex.json` (`id: codex`). That JSON is
UI data only — the op-to-tool map is this file.

Pass the host explicitly when starting a server. Codex shell calls do not
necessarily share exported environment variables:

```bash
node "$SKILL/assets/review-server.mjs" serve --file "$FILE" --port 7788 --host codex --session "$CODEX_THREAD_ID"
```

## Operation map

| Host op | Codex tool | How |
| --- | --- | --- |
| `background(cmd)` | persistent shell execution (`exec_command`) | Start with a short yield and retain the returned session id. The review server must stay alive. |
| `watch_next(cmd)` | foreground `exec_command` | Run `watch --all --next --timeout 25 --session "$CODEX_THREAD_ID"` with a 30-second tool yield. It completes inside the call with one event or `IDLE`; call it again while reviews remain open. |
| `stop(handle)` | `write_stdin` | Send Ctrl-C (`\u0003`) to the retained review-server session. The bounded watcher leaves no process to stop. |
| `run(cmd)` | foreground `exec_command` | Use for `claim`, `publish`, `reply`, `share`, `status`, and `unanswered`. |
| `edit` | `apply_patch` | Change the wireframe or application source without overwriting unrelated work. |
| `subagent(task)` | Codex subagent tool | In Review, the user requests delegation by handing out a comment or enabling Parallel mode. Start one worker per independent group from the delegated claim. The parent keeps reply and publish. Polish starts its workers the same way, one per part. See *Polish* below. |
| `share(file)` | no generic public Artifact publisher | Profile uses `capabilities.share: copy`; offer the HTML file or an offline bundle instead of inventing a URL. |
| `browser_capture` | Codex Browser controls, when installed. Otherwise Playwright through `exec_command` | Navigate, resize, screenshot, and run `harvest-reference.js`. For Playwright, use the project's own copy, or install it in a scratch folder outside the repo after asking the user. If neither works, use screenshots supplied by the user. |
| `user_browser` | ChatGPT browser extension in the desktop app | Use the user's connected browser and the steps below. |

## Signed-in browser for Proofread

Use the ChatGPT browser extension in the user's signed-in browser profile.
Follow the Chrome control skill to connect to the extension browser and read
its browser documentation. The integrated browser cannot stand in for the
user's connected profile.

Proofread uses in-page scripts to paste copy and capture Markdown without
changing the system clipboard. The read-only Playwright evaluator cannot
perform those operations. Use the selected tab's documented `cdp` capability
through the extension. If it is unavailable, tell the user that Proofread
requires Developer mode with full CDP access for `https://chatgpt.com`. Honor
the browser's site approval and stop if the user or workspace denies access.

| Step | How |
| --- | --- |
| `open(url)` | Create a tab with `browser.tabs.new()` and navigate with `tab.goto(url)`. For each later batch, close the previous tab after verifying its reply and create a fresh tab. |
| `run_script(tab, script)` | Use `runProofreadScript(tab, script)` as shown below. Pass each complete script and use its returned value. |
| `screenshot(tab)` | Use `tab.screenshot()` and display the result through the browser tool. |
| `close(tab)` | Use `tab.close()` on the tab created for the batch, including when the workflow stops early. |

In the browser session, import the runner by absolute path from this plugin.
Read each script file as UTF-8, or pass the reply slice expression as a string.
Return the result to the workflow using the browser tool's normal output.

```js
const { readFile } = await import('node:fs/promises')
const { runProofreadScript } = await import('/absolute/path/to/skills/review/hosts/codex-proofread.mjs')
const session = await runProofreadScript(tab, await readFile('/absolute/path/to/skills/proofread/assets/page/session.js', 'utf8'))
nodeRepl.write(session)
```

Run the sign-in and temporary-chat checks before inserting each batch. If a
browser call fails, report the failed step and close the Proofread tab. A send
may have completed before the tool reported a failure.

## Concrete start sequence

```bash
SKILL=<path to plugins/vstack/skills/review>
FILE=wireframes/example.html

node "$SKILL/assets/review-server.mjs" publish --file "$FILE" --label "Initial version"

# persistent exec session; retain its session id
node "$SKILL/assets/review-server.mjs" serve --file "$FILE" --port 7788 --host codex --session "$CODEX_THREAD_ID"

# foreground exec_command, yield 30s; it returns within 25s
node "$SKILL/assets/review-server.mjs" watch --all --next --timeout 25 --session "$CODEX_THREAD_ID"

# REVIEW prints this exact command; run it before reading brief.md
node "$SKILL/assets/review-server.mjs" claim --file <page.html> --token <token> --session "$CODEX_THREAD_ID"
```

Tell the user **http://localhost:7788/** (or `/__review/` for live `--app`).

## Native notifications

Use this path when the owner asks for persistent monitoring of trusted local
text, a wireframe, or a development app. The workspace shares an origin with content
under review, so use bounded waits for public or untrusted content. Use the
ordinary server start above and an explicitly approved local execution of the
monitor in a separate persistent shell session:

```bash
node "$SKILL/hosts/codex-monitor.mjs" --trust-review --file "$FILE"
```

Run both the review server and the monitor from the owning Codex thread’s
working directory. Pass the absolute path to the file when it lives elsewhere.
For live reviews use `--name "$NAME"` in place of `--file "$FILE"`.

Native notifications use the current profile’s local App Server. For a local
terminal, start it with `codex app-server daemon start`, then open new chats
with `codex --remote unix://` or resume a saved chat with
`codex resume <thread> --remote unix://` under the same profile. Close the
original terminal session before moving an existing thread to the daemon.

If the chat already runs on a different local Unix socket, pass the absolute
path you used for `codex --remote unix://PATH`:

```bash
node "$SKILL/hosts/codex-monitor.mjs" --trust-review --file "$FILE" --socket /path/to/app-server.sock
```

The socket and its private parent directory must belong to your user. Some
Codex Desktop chats are hosted by an App Server without a local socket
available to Visual Stack. Use the bounded waits below for those chats, or
close the original session and resume it through the shared daemon. Reading a
saved chat from a daemon can succeed while its status is still `notLoaded`.

The installed plugin’s Interrupt and SessionEnd hooks must be trusted in
Codex. The monitor verifies that the daemon hosts the chat before checking the
hooks. Wait for its linked message. For a chat on another host, use the bounded
waits below.

A `vstack.review_feedback` tool result means feedback is pending for the
review you started. Run a short foreground check for that review:

```bash
node "$SKILL/assets/review-server.mjs" watch --file "$FILE" --next --timeout 1 --session "$CODEX_THREAD_ID"
```

Use `--name "$NAME"` for a live review. If it prints a claim, run that command
and read the brief. A delegated claim names the individual briefs. Follow the
Review skill’s grouping and delegation rules. If a notice has already been
claimed or cleared, continue with the work in flight. After answering, leave
the monitor linked and return control to the owner. It can wake this chat
while idle or join its active regular turn. Approval, closure, or interruption
ends the monitor. Stop the retained monitor process if the owner asks to stop
while the chat is idle. When the owner resumes after an interruption, restart the review server with the same subject before starting a fresh monitor. Saved comments stay in the review.

## Bounded waits

1. Run `watch --all --next --timeout 25 --session "$CODEX_THREAD_ID"` as a
   foreground shell call with a 30-second yield.
2. On `IDLE`, run the command printed on the `WAIT` line again. On `REVIEW`,
   run the printed claim before reading the brief. A delegated claim names one
   brief per comment. Use a subagent per independent group when the reviewer
   requested delegation. When tools are unavailable, work through the briefs
   in order.
3. On `APPROVED`, `CLOSED`, or `SHARE`, follow the core Review skill.
4. Before ending a turn, run `unanswered --all --session "$CODEX_THREAD_ID"`
   and finish or reply to any claimed round. The trusted Stop hook also checks
   this. Resume bounded waits after each publish while the review is active.

## Share

Codex has no generic Artifact-equivalent for this local review loop. The
workspace therefore hides the public-link request. If the user needs something
portable, attach the wireframe HTML or run `assets/bundle-artifact.mjs` to make
an offline review copy. Do not claim that either is a hosted public URL.

## Polish

`$vstack:polish` serves its pages through `lib/json-bridge.mjs` rather
than the review server. The same rules apply:

- Start `serve` in a persistent `exec_command` session with `--host codex`, so
  the page names Codex, and retain the session id.
- Wait with the bounded form, as a foreground `exec_command` with a 30-second
  yield: `watch --json <doc.json> --tool polish --next --timeout 25 --seq <n>`.
- Every wait ends with a `WAIT` line. Run that exact command next; it carries
  the seq the wait reached.
- Keep waiting until `APPROVED` or `CLOSED`. Do not send the final response
  while the owner is still answering.
- Running Polish is the request to delegate. Start its workers with the Codex
  subagent tool, one per part in *Run the work in parallel*, without waiting for
  the user to ask for subagents.
- Set each worker's reasoning effort to the one `effortLevels` names, and leave
  the model unset, so it runs on the session's model.
- Codex caps how many agents run at once. If a spawn is refused, wait for a
  worker to finish and start the next one. Do not drop its part.
- Keep the bounded waits going while workers run. Collect each worker's result
  between two waits, and wait for all of them before writing the report.
- Workers share the session's sandbox and approvals. If a worker cannot open a
  browser, capture its screens yourself and hand it the files.
- When the owner turns on Proofread, use the signed-in browser steps above.
  If Proofread stops, say why and carry on with Polish. For reference capture
  behind a sign-in, ask the owner for screenshots if browser capture is unavailable.

## Install and discovery

The plugin manifest at `plugins/vstack/.codex-plugin/plugin.json` exposes the
Visual Stack skills to Codex. This adapter covers Review, Polish, and Proofread.
Install the repository marketplace, then install the plugin:

```text
codex plugin marketplace add Cavalry-Collective/visual-stack
codex plugin add vstack@cavalry-collective
```

Start a new Codex thread and invoke **`$vstack:review`**, or describe a wireframe or
UI-review task and let the skill trigger implicitly.

Update detection uses the version directory Codex unpacked this copy into
(`capabilities.updateDetect: codex-install`), so the workspace says when a newer
release exists. Update with the two commands the banner shows:

```text
codex plugin marketplace upgrade cavalry-collective
codex plugin add vstack@cavalry-collective
```

A running Codex thread keeps the copy it started with. Start a new thread after
updating.
