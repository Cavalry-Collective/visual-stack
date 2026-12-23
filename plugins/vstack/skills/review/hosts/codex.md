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
| `subagent(task)` | Codex subagent tool | In Review, the user requests delegation by handing out a comment or enabling Parallel mode. Start one worker per independent group from the delegated claim. The parent keeps reply and publish. |
| `share(file)` | no generic public Artifact publisher | Profile uses `capabilities.share: copy`; offer the HTML file or an offline bundle instead of inventing a URL. |
| `browser_capture` | Codex Browser controls, when installed | Navigate, resize, screenshot, and run `harvest-reference.js`. If Browser is unavailable, use screenshots supplied by the user. |
| `user_browser` | **Not available** | Codex Browser has not been tested against the user's signed-in browser. The proofread skill stops and says so. |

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

Use this path when the owner asks for persistent monitoring of a trusted local
wireframe or development app. The workspace shares an origin with content
under review, so use bounded waits for public or untrusted content. Use the
ordinary server start above and an explicitly approved local execution of the
monitor in a separate persistent shell session:

```bash
node "$SKILL/hosts/codex-monitor.mjs" --trust-review --file "$FILE"
```

For live reviews use `--name "$NAME"` in place of `--file "$FILE"`, from the
same directory as `serve`. The installed plugin’s Interrupt and SessionEnd
hooks must be trusted in Codex. The monitor checks that the local App Server
owns the chat and that the hooks are enabled and trusted. Wait for its linked
message. If it cannot start, continue with bounded waits below.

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
- The profile has no `effortLevels`, so the review runs on the session's model
  whatever effort the owner picks.
- `user_browser` is not available, so the Proofread experiment cannot run. Say
  so if the owner turned it on, and carry on without it. For a site behind a
  sign-in, ask the owner for screenshots.

## Install and discovery

The plugin manifest at `plugins/vstack/.codex-plugin/plugin.json` exposes the
Visual Stack skills to Codex. This adapter covers review and Polish. Install the repository marketplace, then install the plugin:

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
