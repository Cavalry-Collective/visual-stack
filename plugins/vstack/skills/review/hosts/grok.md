# Host adapter: Grok Build

Implements [contracts/host.md](../../../contracts/host.md) for **Grok Build**
(and the Grok coding TUI). Profile: `plugins/vstack/host-profiles/grok.json`
(`id: grok`). That JSON is UI data only — the op-to-tool map is this file.

**Always** set the host so the workspace says “Grok”, not the default:

```bash
export VSTACK_HOST=grok
# or pass --host grok on serve (and prefer it on every command)
```

---

## Operation map

| Host op | Grok tool | How |
| --- | --- | --- |
| `background(cmd)` | `run_terminal_command` with `background: true` | `serve` must outlive the turn |
| `watch_stream(cmd)` | **`monitor`** tool, `persistent: true` | `watch --all --stream` — each stdout line is a chat event |
| `stop(handle)` | `kill_command_or_subagent` with the task id | After approve or when ending the review |
| `run(cmd)` | `run_terminal_command` (foreground) | `publish`, `reply`, `ack`, `status`, `unanswered` |
| `edit` | file edit tools (`search_replace`, `write`, …) | HTML wireframe or app source |
| `subagent(task)` | **`spawn_subagent`**, `run_in_background: true`, default type | One per group of related comments in a `DELEGATE` event. Give it the `brief-<id>.md` of each comment in its group, tell it to change only what those comments ask for, and let it run beside the round you are on. Collect a result with `get_command_or_subagent_output`. Polish starts its workers the same way, one per part. See *Polish* below |
| `share(file)` | **Not available** as a public Artifact | Profile `capabilities.share: copy` — do not run the share-URL flow; UI hides “Publish a link” |
| `browser_capture` | Browser MCP / chrome-devtools when connected. Otherwise Playwright through `run_terminal_command` | For Playwright, use the project's own copy, or install it in a scratch folder outside the repo after asking the user. If neither works, use user screenshots per skill §2 |
| `user_browser` | **Not available** | Not tested against the user's signed-in browser. The proofread skill stops and says so. |

---

## Concrete start sequence

```bash
SKILL=<path to plugins/vstack/skills/review>
FILE=wireframes/example.html

node "$SKILL/assets/review-server.mjs" publish --file "$FILE" --label "Initial version" --host grok

# background: true
node "$SKILL/assets/review-server.mjs" serve --file "$FILE" --port 7788 --host grok

# monitor, persistent: true
node "$SKILL/assets/review-server.mjs" watch --all --stream

# then answer the HANDSHAKE line it prints, with run_terminal_command
node "$SKILL/assets/review-server.mjs" ack --all --token <token from that line>
```

The `HANDSHAKE` line arrives as soon as `monitor` has it. Answer it with `ack`,
and the watcher is live from then on.

Tell the user **http://localhost:7788/** (or `/__review/` for live `--app`).

---

## Events → agent turns

When `monitor` delivers a line:

| Line prefix | Action (same as [review-loop.md](../../../contracts/review-loop.md)) |
| --- | --- |
| `HANDSHAKE` | Run the `ack` command it prints, immediately — the watcher goes live once you do |
| `REVIEW` | read the `brief.md` it names, apply it, then `publish --close` / `reply` — never delete protocol files |
| `DELEGATE` | group related comments, start one subagent per group on their `brief-<id>.md` files, and carry on with the round you are on; close and reply yourself |
| `SHARE` | Host has no artifact share — tell the user to copy/export the HTML, or use `bundle-artifact.mjs` for a file they can send |
| `APPROVED` | Confirm; offer next pipeline stage if applicable |
| `CLOSED` | Note the review ended |

Run `unanswered --all` before you end a turn, and settle whatever it names.
Grok cannot gate the end of a turn, so rule 14 of
[review-loop.md](../../../contracts/review-loop.md) is yours to keep.

---

## Polish

`/polish` serves its pages through `lib/json-bridge.mjs` rather than the review
server. Start `serve` with `--host grok`, and run its `watch --stream` command
under `monitor`.

- Running Polish is the request to delegate. Start one `spawn_subagent` per part
  in *Run the work in parallel*, with `run_in_background: true`.
- Use the default `general-purpose` type. `explore` and `plan` cannot write the
  files a worker returns.
- Put the whole task in `prompt`: the target, the files to read, the output
  folder and what to return. A worker sees none of this conversation.
- Leave `isolation` at `none`, so workers write into the round's folder.
- Workers cannot start workers of their own.
- Workers inherit the session's browser MCP, which is one shared browser. Give
  each its own Playwright browser instead. Without Playwright, take the
  screenshots yourself and hand workers the files.
- The profile has no `effortLevels`, because `spawn_subagent` documents no effort
  setting. The page hides Effort, and workers run on the session's model.

---

## Install / discovery

Grok Build can install the plugin from a local Visual Stack checkout:

```bash
grok plugin install /path/to/visual-stack/plugins/vstack
```

The plugin can also be discovered through a Claude Code installation. Check
`grok plugin list` before installing a second copy.

For a skill-only installation, clone Visual Stack somewhere stable and write
a thin entry skill under `<grok-home>/skills/` or `<project>/.grok/skills/`.
Point it to this tree so all skills share the engine:

```markdown
---
name: review
description: >
  Build a UI wireframe and review it — or an app that is already running —
  in an interactive workspace, commenting directly on the screen.
---

1. `export VSTACK_HOST=grok` for every review-server process this session, and
   pass `--host grok` on `serve` so the workspace UI says Grok.
2. Read `<visual-stack>/plugins/vstack/skills/review/hosts/grok.md` — the op map.
3. Read `<visual-stack>/plugins/vstack/skills/review/SKILL.md` and follow it.
4. `$SKILL` for CLI commands is `<visual-stack>/plugins/vstack/skills/review`.

Do not use Claude Code tool names (Monitor, Artifact, TaskStop,
run_in_background). Use only the ops mapped in `hosts/grok.md`.
```

Copying `plugins/vstack/skills/review` outright works too, but only if `hosts/`,
`assets/`, and the relative paths up into `lib/` come with it — and then updates
have to be copied again.

Update banners are off for Grok (`updateDetect: none`); pull the repo to update.

---

## Notes

- Do not invent a public share URL. If they need a file to send, bundle or
  attach the HTML; optionally run `bundle-artifact.mjs` for a self-contained
  review copy (comments stay local / clipboard).
- Prefer one persistent `monitor` for `--all` rather than re-arming one-shot
  `watch` every round.
