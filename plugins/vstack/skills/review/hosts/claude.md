# Host adapter: Claude Code

Implements [contracts/host.md](../../../contracts/host.md) for **Claude Code**.
Profile: `plugins/vstack/host-profiles/claude.json` (`id: claude`). That JSON is
UI data only — the op-to-tool map is this file.

Pass on every server command (or export once per shell):

```bash
export VSTACK_HOST=claude
# or:  --host claude
```

Default when unset is `claude`, so existing installs keep working without this.

---

## Operation map

| Host op | Claude Code tool | How |
| --- | --- | --- |
| `background(cmd)` | Bash / shell with `run_in_background: true` | `node …/review-server.mjs serve …` must outlive the turn |
| `watch_stream(cmd)` | **Monitor** tool, `persistent: true` | `node …/review-server.mjs watch --all --stream --session "$CLAUDE_CODE_SESSION_ID"` — Monitor delivers each line to the session as it arrives. `CLAUDE_CODE_SESSION_ID` is set in every shell and is the id the Stop hook receives, which is what binds each delivery to this session |
| `stop(handle)` | TaskStop / stop the background task | After approve or when ending the session |
| `run(cmd)` | Bash (foreground) | `publish`, `reply`, `ack`, `share`, `status`, `unanswered` |
| `edit` | Edit / Write tools | Change the HTML file or app source |
| `subagent(task)` | **Agent** tool, `subagent_type: "general-purpose"` | One per group of related comments in a `DELEGATE` event. Give it the `brief-<id>.md` of each comment in its group, and tell it to change only what those comments ask for and to report back rather than publish. Leave it in the background so the round you are on carries on. Polish starts its workers the same way, one per part, each in the background. When a skill passes a model and an effort, set the Agent tool's `model` and `effort` to them |
| `share(file)` | **Artifact** tool (favicon 🎨) | Publish the wireframe file; then `share --url <url>` |
| `browser_capture` | Claude-in-Chrome / browser tools | Navigate, screenshot, run `harvest-reference.js`. A Claude in Chrome screenshot is not saved as a file, so for Research save a capture as a PNG file with a headless browser: Playwright when the project has it, otherwise the installed Chrome run as `"<chrome>" --headless --screenshot=<file> --window-size=1440,900 <url>` |
| `web_search(query)` | **WebSearch** | Read a result page with **WebFetch** |
| `user_browser` | Claude in Chrome | See the table below. If its tools are missing, ask the user to run `/chrome` |

### `user_browser` steps

| Step | Tool | How |
| --- | --- | --- |
| `open(url)` | `tabs_context_mcp`, `tabs_create_mcp`, `navigate` | Get the tab context first, then work in a new tab. If the tool reports several browsers and none selected, ask the user which one, as the tool requires |
| `run_script` | `javascript_tool`, action `javascript_exec` | A script times out at 45 seconds. A result is cut to about 1,000 characters and marked `[TRUNCATED]`. Output that looks like a secret or encoded data can be redacted. Send several reads in one `browser_batch` call |
| `screenshot` | `computer`, action `screenshot` | |
| `close` | `tabs_close_mcp` | |

---

## Concrete start sequence

```bash
SKILL=<this skill dir>   # …/skills/review
FILE=wireframes/example.html

node "$SKILL/assets/review-server.mjs" publish --file "$FILE" --label "Initial version" --host claude

# background:
node "$SKILL/assets/review-server.mjs" serve --file "$FILE" --port 7788 --host claude

# watch_stream (Monitor, persistent: true):
node "$SKILL/assets/review-server.mjs" watch --all --stream --session "$CLAUDE_CODE_SESSION_ID"

# then answer the HANDSHAKE line it prints, with Bash (foreground):
node "$SKILL/assets/review-server.mjs" ack --all --token <token from that line>
```

The `HANDSHAKE` line arrives in the session as soon as Monitor has it. Answer it
with `ack`, and the watcher is live from then on.

Tell the user **http://localhost:7788/**.

---

## Share

On `SHARE` event or user request:

1. Publish `$FILE` with the **Artifact** tool.
2. `node "$SKILL/assets/review-server.mjs" share --file "$FILE" --url "<artifact-url>"`

Live review: publish the capture at `<store>/versions/v<n>.html` — `store` comes from `status` — and say it is a still.

Offline remote comments: `bundle-artifact.mjs` — Send becomes copy (no session).

---

## Round gate

Claude Code is the only Host that can gate the end of a turn, so the plugin
ships a Stop hook at `plugins/vstack/hooks/hooks.json`. It runs
`review-server.mjs unanswered --all --session <session_id>` and blocks the turn
while a comment **this session** took delivery of is still unanswered, telling
you which one and which command settles it. Rules 14 and 16 of
[review-loop.md](../../../contracts/review-loop.md) are what it enforces.

Delivery carries a session only when the watcher was started with
`--session "$CLAUDE_CODE_SESSION_ID"`, as the operation map says — a watcher
started without it leaves its deliveries unowned, and the gate does not hold
anyone for those.

It blocks at most once per turn, and it stands aside whenever no review has a
server behind it.

---

## Notes

- Update detection uses Claude’s install record (`capabilities.updateDetect: claude-install`).
- Skill invocation in the marketplace: `/vstack:review`.
