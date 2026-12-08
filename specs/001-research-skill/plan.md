# Implementation Plan: Research skill

**Branch**: `research-skill` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-research-skill/spec.md`

## Summary

Ship `plugins/vstack/skills/research/` as Visual Stack's fourth discoverable
skill, in release 6.28.0. It follows Polish's shape:

- The agent serves one self-contained board page over `lib/json-bridge.mjs`.
- The board and the agent exchange one JSON document. Each key has one writer.
- The agent's results reach the board through a small stdlib CLI,
  `assets/research.mjs`. Its `sync` command merges the agent's results into the
  document. It also embeds screenshots, attached images and mockup HTML into
  the board's page copy, and the open tab reloads into that copy.

The board is the wireframe at commit `64bfe4f` with these changes:

- The sample data, the embedded Review workspace and the local quick-fix
  screen are removed.
- Every board string reads in English and Chinese through the shell's EN /
  中文 switch, as in Polish. The board saves `lang`, and the agent writes in
  it.
- Its timed fake progress and local mockup generator are replaced with state
  from the agent.

Details are in [research.md](research.md), [data-model.md](data-model.md) and
[contracts/](contracts/).

## Technical Context

**Language/Version**: JavaScript as Node ≥ 18 ES modules for the CLI. Plain
browser JavaScript inside the self-contained board page.

**Primary Dependencies**: None beyond the Node standard library. The plugin
pieces it reuses are `lib/json-bridge.mjs`, `lib/workdir.mjs`,
`lib/live-link.mjs` (through the bridge), `lib/shell/` stamped by
`lib/build-shell.mjs`, and the host profiles. The e2e suite keeps its existing
dev dependencies: cucumber-js and playwright-core.

**Storage**: Files under `.vstack/local/research/` in the project, resolved
through `lib/workdir.mjs` with a new `TOOL.research`:

- `<subject>.json` is the board document.
- `<subject>.html` is the page copy the bridge serves.
- `<subject>/` holds `work.json`, `shots/`, `attachments/`, `rounds/` and
  `handoff/`.

**Testing**:

- A new unit test file, `skills/research/tests/research.mjs`, for the CLI's
  pure rules.
- A new e2e feature, `e2e/features/research.feature`. A mock agent writes
  `work.json` and runs `research.mjs sync`, which is what a real session does.
- The existing suites, `build-shell.mjs check` and both
  `claude plugin validate --strict` commands.

**Target Platform**: Claude Code, Codex and Grok Build as hosts. The board runs
in the owner's desktop or phone browser. It also opens off disk and inside an
Artifact.

**Project Type**: A coding-agent plugin skill: a SKILL.md, a page and a CLI.

**Performance Goals**:

- The first mockup arrives within 15 minutes of Research idea (SC-001).
- A regenerated round arrives within 5 minutes (SC-006).
- The board reflects an agent result within about 2 seconds, which is the
  bridge's 1 s poll plus one reload.

**Constraints**:

- The page works over http, off disk and in an Artifact under a CSP that
  blocks external requests.
- The bridge binds to `127.0.0.1`.
- Nothing is written outside the project.
- The board reads in English and Chinese. Its copy sits in one `STR` table of
  `[en, zh]` pairs.
- The bridge caps a save at 8 MB, and it stores every version of the document
  in its history. Large binary data therefore never goes into the document.

**Scale/Scope**:

- One board per idea.
- 4 to 8 references, each with up to 3 screenshots of at most 2 MB each.
- Rounds are not capped.
- Up to 4 attached images.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|---|---|---|
| I. Layering | SKILL.md names Host ops only. Tool names go in `hosts/*.md`. A new optional op, `web_search`, is added to `contracts/host.md` and mapped in all three adapters. The board names the agent from `window.__VSTACK_HOST__`. | Pass |
| II. Self-contained pages | `board.html` links nothing. Assets are embedded into the page copy, not fetched. The page registers in `PAGES` and is stamped. Mockups render from embedded HTML in a sandboxed `srcdoc` frame. | Pass |
| III. Plain Node | `research.mjs` uses `node:fs`, `node:path` and `node:crypto` only. State resolves through `workdir.mjs`. | Pass |
| IV. Tests by flow | No existing flow covers research. A new feature file and a new unit file are justified in [research.md](research.md) §8. Cross-cutting checks run once: reload in Story 1 and phone width in Story 4. | Pass, justified |
| V. Versioning | 6.28.0 in both host manifests, marketplace consistency, and a CHANGELOG entry, all in the same branch. | Pass |
| VI. Simplicity | One CLI with two commands, `start` and `sync`. No new server, route or host profile flag. The board reuses the bridge's events. | Pass |
| VII. Verified | The quickstart drives a real run in Claude Code and Codex before shipping. | Pass |

Re-check after Phase 1: still passes. The design added no dependency, route
or profile field.

## Project Structure

### Documentation (this feature)

```text
specs/001-research-skill/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── board-document.md     # the JSON the page and the agent exchange
│   └── research-cli.md       # research.mjs start | sync, exit codes, output
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
plugins/vstack/
├── skills/research/
│   ├── SKILL.md                    # new; host-neutral, Host ops only
│   ├── assets/
│   │   ├── board.html              # new; from the wireframe, stamped shell, no sample data
│   │   └── research.mjs            # new; CLI (start, sync) + exported pure rules
│   └── tests/research.mjs          # new; unit tests grouped by rule
├── lib/
│   ├── workdir.mjs                 # TOOL.research
│   └── build-shell.mjs             # PAGES += skills/research/assets/board.html
├── contracts/
│   ├── host.md                     # optional op web_search; browser_capture saves to a file
│   └── bridge-loop.md              # research joins the list of bridge users
├── skills/review/hosts/
│   ├── claude.md                   # map web_search; capture-to-file route
│   ├── codex.md                    # same
│   └── grok.md                     # same
├── .claude-plugin/plugin.json      # 6.28.0, description sentence from README
└── .codex-plugin/plugin.json       # 6.28.0, description sentence from README
.claude-plugin/marketplace.json     # description consistent with the Claude manifest
e2e/
├── features/research.feature       # new; one scenario per story
├── steps/research.steps.mjs        # new; board UI and mock agent steps
└── support/world.mjs               # startReportServer takes a tool option
.github/workflows/ci.yml            # run skills/research/tests/research.mjs
CHANGELOG.md                        # 6.28.0
README.md                           # Research section and get-started lines
CLAUDE.md                           # Commands list; Skills paragraph names research
CONTRIBUTING.md                     # test command list
```

**Structure Decision**: The skill lives under `skills/` with Polish's
`<name>/SKILL.md + assets/` shape, so every host discovers it. Its pure rules
live in `assets/research.mjs`, beside the page they feed, because no other
skill uses them. That keeps `lib/` free of single-use code.

## Complexity Tracking

| Addition | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| `research.mjs` CLI | The agent must turn image files into data URIs inside a page and merge its results without overwriting the owner's votes. | Hand edits by the agent cannot base64-encode images reliably. Writing images into the JSON document bloats every save and every history version. |
| `web_search` Host op | Research needs a web search, and no existing op names one. | Using `browser_capture` to drive a search engine page breaks on consent walls, and it hides from the adapter which tool to use. |
| New e2e feature file | Research is a new user flow with its own page. | `report.feature` is Polish's flow. Adding research steps there would mix two flows. |
