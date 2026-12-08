---
description: "Task list for the Research skill"
---

# Tasks: Research skill

**Input**: Design documents from `specs/001-research-skill/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/,
quickstart.md

**Tests**: Requested. There is one unit test file for the pure rules and one
e2e feature with one scenario per story. Write each test first, and confirm it
fails before you implement.

**Organization**: Tasks are grouped by user story. The story phases follow the
order of the board's flow (US1, US2, US3, US4, US5), not the priority order:

- US3 (P2) comes before US4 (P1) because the questions screen holds the Build
  action.
- Each story's e2e scenario seeds its own starting stage through the mock
  agent, so each story stays testable on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel, because it touches different files and depends
  on no unfinished task.
- **[Story]**: The user story the task belongs to.
- Paths are relative to the repository root.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Register the tool and the Host op that every story needs.

- [X] T001 Add `research: 'research'` to `TOOL` in `plugins/vstack/lib/workdir.mjs`. Extend the existing subject-resolution group in `plugins/vstack/skills/review/tests/workdir.mjs` with an assertion that `subjectDir(temp, TOOL.research, 'idea')` resolves to `.vstack/local/research/idea`.
- [X] T002 [P] Add the optional op `web_search(query) → results` to `plugins/vstack/contracts/host.md`. In the same file, state under `browser_capture` that Research needs a capture saved as a file. Add `research` to the list of bridge users in `plugins/vstack/contracts/bridge-loop.md`.
- [X] T003 [P] Map `web_search`, and the route that saves a capture as a file, in `plugins/vstack/skills/review/hosts/claude.md`, `plugins/vstack/skills/review/hosts/codex.md` and `plugins/vstack/skills/review/hosts/grok.md`, as research.md §9 describes.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The CLI, the board page shell and the test harness that every
story builds on.

**⚠️ CRITICAL**: No story work starts until this phase is complete.

- [X] T004 Write the unit tests in `plugins/vstack/skills/research/tests/research.mjs`, grouped by rule: `validateWork`, `checkSelfContained`, `placeOnPlane`, `mergeWork`, and `embedAssets` with `assetRevision`. Follow contracts/research-cli.md. Run the file and confirm it fails.
- [X] T005 Implement and export the pure rules in `plugins/vstack/skills/research/assets/research.mjs` until T004 passes:
  - `validateWork` enforces data-model.md `Reference.id`, `Reference.why`, `Reference.source`, `Reference.x`, `Reference.y`, `Reference.shots`, `Board.references`, `Board.progress`, `Step.id`, `Board.note`, `Board.problem`, `Board.handled`, `Questions.directions`, `Questions.audience`, `Questions.action`, `Round.n`, `Round.parent` and `Round.file`.
  - `checkSelfContained` follows research.md §6.
  - `placeOnPlane` follows research.md §7.
  - `mergeWork` follows contracts/board-document.md, *Ownership*, and enforces data-model.md `Board.run` and `Board.stage`. It moves the stage only when `work.handled` equals `request.n`.
  - `embedAssets` and `assetRevision` follow contracts/board-document.md, *Embedded assets block*.
- [X] T006 Implement `research.mjs start` in `plugins/vstack/skills/research/assets/research.mjs`, per contracts/research-cli.md. It covers a new board, resume and `--fresh`. It writes data-model.md `Board.version`, `Board.subject`, `Board.run`, `Board.stage` and `Board.request`. Resolve paths with `subjectDir` from `plugins/vstack/lib/workdir.mjs`. Add a `start` case to `plugins/vstack/skills/research/tests/research.mjs`, run in a temp folder.
- [X] T007 Implement `research.mjs sync` in `plugins/vstack/skills/research/assets/research.mjs`, per contracts/research-cli.md:
  - Move attachments out of the document into content-hashed files (data-model.md `Brief.attachments`).
  - Write the page before the document, both with `writeAtomic` from `plugins/vstack/lib/live-link.mjs`.
  - Return exit codes 0, 1, 2 and 3.
  - Add a `sync` case to `plugins/vstack/skills/research/tests/research.mjs`. It covers no write when nothing changed and `STARTED_OVER`.
- [X] T008 Create `plugins/vstack/skills/research/assets/board.html` from `wireframes/research-reference-board.html`:
  - Remove every part in research.md §14.
  - Add the empty assets block `<script type="application/json" id="research-assets">{"revision":""}</script>`.
  - Move all copy into one `STR` table of `[en, zh]` pairs, as in `plugins/vstack/skills/polish/assets/review-start.html`, with `{agent}` filled from `window.__VSTACK_HOST__`.
  - Register the page in `PAGES` in `plugins/vstack/lib/build-shell.mjs`.
  - Run `node plugins/vstack/lib/build-shell.mjs stamp`, then `check`.
- [X] T009 Wire the board to the bridge in `plugins/vstack/skills/research/assets/board.html`:
  - Read `window.__VSTACK_BRIDGE__` and load `/doc`.
  - Apply SSE pushes. Reload when a push's data-model.md `Board.assets` differs from the embedded `revision`.
  - Add `save()` and `raise(kind, fields)`, which increments data-model.md `Request.n` and sets `Request.kind`.
  - Treat a request as pending while `Request.n` is greater than data-model.md `Board.handled`. The page never writes `Board.handled` or `Board.problem`.
  - Show the link state with `VSShell.setLink`.
  - Route screens from data-model.md `Board.stage`, and save `stage` and `Board.current` on Back moves.
  - Key the other-tab notice by the document name.
  - Without a bridge, render the embedded `snapshot` read-only.
- [X] T042 Add the language switch to `plugins/vstack/skills/research/assets/board.html` (FR-072):
  - Write every board string in Chinese beside its English in the `STR` table.
  - Re-render the current screen on `VSShell.onLang`, keeping drafts, focus and the open dialog.
  - Save data-model.md `Board.lang` on every save, and on a language switch alone.
  - Open in the saved `lang` when the document has one.
- [X] T010 [P] Extend `startReportServer` in `e2e/support/world.mjs` to take a `tool` option and keep `polish` as the default. Add a research start helper that runs `research.mjs start`, then serves `<subject>.json` with `--tool research`.
- [X] T011 [P] Add the mock agent's research surface to `e2e/support/mock-agent.mjs`: `writeWork(world, patch)`, which merges into `<subject>/work.json`, and `sync(world)`, which runs `research.mjs sync` and returns its exit code and output. Add a helper that writes tiny PNG fixtures into the scenario's temp folder.
- [X] T012 [P] Run the new unit file in CI and list it in the docs. Add a step to `.github/workflows/ci.yml`, and add the command to the test list in `CLAUDE.md` *Commands* and in `CONTRIBUTING.md`.
- [X] T013 Write the skeleton of `plugins/vstack/skills/research/SKILL.md`. Include a *Safety* section for FR-025 and FR-071: write only inside the project, and send nothing beyond the host's own web tools.
  - Front matter with `name: research` and a description that says when to use the skill.
  - *Host*: load the adapter as in §0 of `../review/SKILL.md`, and list the ops used.
  - *Step 1, Open the board*: the subject slug (research.md §12), then `start`, `serve`, and the watch command by `capabilities.watch`.
  - The event and request tables from contracts/board-document.md.
  - Use Host ops only, and no tool names.

**Checkpoint**: The board opens empty over the bridge, `sync` round-trips, and
the unit tests pass.

---

## Phase 3: User Story 1 - Research an idea from the scratchpad (Priority: P1) 🎯 MVP

**Goal**: From an idea typed in the board to real references on the plane.

**Independent Test**: Start an empty board, then write an idea and press
Research idea. The mock agent ticks progress, adds references and runs
`sync`. The plane shows them with screenshots, reasons, sources and positions.

- [ ] T014 [US1] Create `e2e/features/research.feature`, with a feature description that says why it is a new flow, and the `@browser` scenario "An idea becomes references on the plane". Put its steps in `e2e/steps/research.steps.mjs`. The scenario covers:
  - An empty Research idea is refused.
  - Half-typed text survives a reload, restored silently. This is the suite's one reload check.
  - Research idea sends `request.kind` `research` with the brief, and `sync` moves the attachment.
  - Progress ticks, and found names appear.
  - The plane shows every reference in its quadrant with no overlap.
  - Stopping the server and serving the board again reopens it on the plane (FR-070). This is the suite's one resume check.
  - Start over needs two presses. After the mock agent's `start --fresh`, `<subject>/` is empty.
  - The 中文 variant: switching the language re-renders the scratchpad and the plane in Chinese and saves `lang: "zh"`. This is the suite's one language check.

  Run it and confirm it fails.
- [ ] T015 [US1] Build the scratchpad screen in `plugins/vstack/skills/research/assets/board.html`:
  - Text, pasted links, and attached images per data-model.md `Brief.text` and `Brief.attachments`, downscaled to at most 1600 px.
  - The unsent draft in `sessionStorage`, restored silently (research.md §4).
  - An empty send is refused (FR-012).
  - Research idea raises `research` and moves `stage` to `researching`.
- [ ] T016 [US1] Build the research screen in `plugins/vstack/skills/research/assets/board.html`:
  - Steps from data-model.md `Board.progress`.
  - The found list, with name and host from `Board.references`.
  - The `Board.note` line.
  - `Board.problem` with Retry. Retry raises `retry`, and the page hides the problem while that request is pending.
  - The no-results message with Back to the brief.
- [ ] T017 [US1] Build the plane screen in `plugins/vstack/skills/research/assets/board.html`:
  - Cards placed from the assets `placements`.
  - Each card shows its first screenshot from the assets, or a placeholder tinted by data-model.md `Reference.tint`, with the name, title, `Reference.why` and the source link.
  - The axis labels from `AXES`.
  - The brief strip with Edit.
  - The title "Rate the N references", where N is the number of references.
- [ ] T018 [US1] Build Start over in `plugins/vstack/skills/research/assets/board.html`:
  - Two presses through `VSShell.armConfirm` (FR-013).
  - Set a new data-model.md `Board.run`, raise `start-over`, reset the owner's keys, empty the agent keys, and clear `sessionStorage` (FR-014, contracts/board-document.md *Ownership*).
- [ ] T043 [US1] Write *Language* in `plugins/vstack/skills/research/SKILL.md`: read `lang` from the board on every `SENT`, and write every string the board shows in it (FR-074). Product names stay as the product spells them.
- [ ] T019 [US1] Write *Step 2, Research* in `plugins/vstack/skills/research/SKILL.md`:
  - Use `web_search` and `browser_capture` to find and capture 4 to 8 references.
  - Write `why`, `x` and `y`, the three question lists and the progress ticks.
  - Follow the capture and sign-in rules in research.md §10. Never enter credentials, sign up or submit forms (FR-025).
  - Degrade as in research.md §9.
  - Handle no results as in the spec's edge cases. Never use sample data.
  - On `start-over`, stop the work in progress and run `start --fresh`.

**Checkpoint**: US1 passes on its own. The MVP gives real references for an
idea.

---

## Phase 4: User Story 2 - Rate the references (Priority: P1)

**Goal**: The owner's likes, dislikes and comments are saved and counted.

**Independent Test**: The mock agent seeds the `rating` stage with six
references. Rate them on cards and in the dialog, and check the saved votes
and the meter.

- [ ] T020 [US2] Add the `@browser` scenario "The owner rates the references" to `e2e/features/research.feature`, with steps in `e2e/steps/research.steps.mjs`. The scenario covers:
  - Rate next opens the first unrated reference.
  - A vote in the dialog advances to the next one.
  - The last vote closes the dialog, the meter reads "6 of 6 rated", and Refine is emphasised.
  - A card vote saves without opening the dialog.
  - Pressing the same vote again clears it.
  - A comment saves and replaces the card's reason.
  - Escape and the browser's Back close the dialog.
  - The document holds data-model.md `Vote.vote` and `Vote.comment`, and `handled` is unchanged.

  Run it and confirm it fails.
- [ ] T021 [US2] Build the reference dialog in `plugins/vstack/skills/research/assets/board.html`:
  - The screenshot strip from the assets, with Enlarge.
  - The source link.
  - The vote panel "Would you use this pattern?".
  - An optional comment per data-model.md `Vote.comment`, saved when the field loses focus.
  - Auto-advance to the next unrated reference.
  - A history entry, so Back closes the dialog.
  - Collapse and reopen.
- [ ] T022 [US2] Build the card vote controls, the rating meter "N of M rated", and the top-bar actions Rate next, Refine N likes and Refine now in `plugins/vstack/skills/research/assets/board.html`. Votes follow data-model.md `Vote.vote` and `Board.votes`. They are saved through `save()` and raise no request (research.md §3).
- [ ] T023 [US2] Add the quiet-save rule to `plugins/vstack/skills/research/SKILL.md`. When `request.n <= handled`, the agent runs `sync` and writes nothing in chat.

**Checkpoint**: US1 and US2 both pass.

---

## Phase 5: User Story 3 - Narrow the brief with three questions (Priority: P2)

**Goal**: The three answers that turn taste into a brief.

**Independent Test**: The mock agent seeds the `rating` stage with votes and
question options. Answer the three questions, edit one, and check the
document.

- [ ] T024 [US3] Add the `@browser` scenario "The owner narrows the brief" to `e2e/features/research.feature`, with steps in `e2e/steps/research.steps.mjs`. The scenario covers:
  - With likes, question 1 offers the likes.
  - With no likes, question 1 offers `directions`. Use a second Examples row for this.
  - Editing question 2 keeps the answer to question 3.
  - Enter submits, and Shift and Enter add a new line.
  - Build raises `build` with data-model.md `Answer.q`, `Answer.a` and `Answer.custom`, and `stage` becomes `building`.

  Run it and confirm it fails.
- [ ] T025 [US3] Build the questions screen in `plugins/vstack/skills/research/assets/board.html`:
  - Question 1 options come from the likes as `name · title`, or from data-model.md `Questions.directions` when nothing is liked.
  - Question 2 uses `Questions.audience` and question 3 uses `Questions.action`.
  - Each question accepts a written answer, kept as a draft in `sessionStorage`.
  - Answers stack, and each has an edit button.
  - The Avoiding list shows disliked references with their comments.
  - Build raises `build`, with answers saved per data-model.md `Board.answers`, `Answer.q`, `Answer.a` and `Answer.custom`.

**Checkpoint**: US1, US2 and US3 pass.

---

## Phase 6: User Story 4 - Get one mockup and regenerate it (Priority: P1)

**Goal**: One live mockup per round, regenerated with a comment, with history
and download.

**Independent Test**: The mock agent seeds the `building` stage, writes
`rounds/round-1.html` and runs `sync`. The mockup shows live. Regenerate,
step back, and download.

- [ ] T026 [US4] Add the `@browser` scenario "The owner gets a mockup and regenerates it" to `e2e/features/research.feature`, with steps in `e2e/steps/research.steps.mjs`. The scenario covers:
  - The build progress shows while `stage` is `building`.
  - Round 1 shows full width.
  - The frame's sandbox lacks `allow-same-origin`, the CSP meta is present, and the mockup's own script runs inside the frame.
  - Regenerate with "darker, serif type" raises `regenerate` with `round` and `comment`.
  - Round 2 is labelled with its comment, Back returns to round 1, and the round history switches rounds.
  - An empty Regenerate is allowed.
  - Download names `vstack-research-<subject>-round-<n>.html`.
  - A round that loads a web font makes `sync` exit 1.
  - The phone-width (390 px) variant keeps the comment form and the actions on screen. This is the suite's one viewport check.

  Run it and confirm it fails.
- [ ] T027 [US4] Build the build-progress screen in `plugins/vstack/skills/research/assets/board.html`. It shows while data-model.md `Board.stage` is `building`, over the current round, using the wireframe's build scene driven by `Board.progress`. A `Board.problem` keeps the previous round on screen and offers Retry.
- [ ] T028 [US4] Build the mockup screen in `plugins/vstack/skills/research/assets/board.html`:
  - A `srcdoc` iframe from the assets `rounds`, with the sandbox and CSP from research.md §6.
  - The round title and meta from data-model.md `Round.n`, `Round.name`, `Round.summary` and `Round.comment`.
  - Back to `Round.parent`.
  - The round history menu, which saves `Board.current`.
- [ ] T029 [US4] Build the regenerate form in `plugins/vstack/skills/research/assets/board.html`:
  - "What should change?" with a `sessionStorage` draft.
  - Enter submits, and Shift and Enter add a new line.
  - Regenerate raises `regenerate` with data-model.md `Request.round` and `Request.comment`.
- [ ] T030 [US4] Build Download HTML in `plugins/vstack/skills/research/assets/board.html`. It saves the embedded round on screen as `vstack-research-<subject>-round-<n>.html`, and the note names the file.
- [ ] T031 [US4] Write *Step 3, Build and regenerate* in `plugins/vstack/skills/research/SKILL.md`:
  - The inputs: brief, votes, comments, answers and the parent round.
  - One self-contained file per round. Scripts are allowed. Nothing external may load.
  - Write `rounds/round-<n>.html`, add it to `rounds`, set `stage` to `mockup`, and run `sync`.
  - On a `sync` exit 1, fix the file and run `sync` again.
  - On a failed build, set `problem`.
  - An empty comment means a visibly different variation.

**Checkpoint**: The whole flow from idea to mockup works.

---

## Phase 7: User Story 5 - Take the mockup further (Priority: P2)

**Goal**: Hand the round on screen to Polish or Review in the same session.

**Independent Test**: The mock agent seeds the `mockup` stage. Choose each
hand-off, and check the request and the board's confirmation.

- [ ] T032 [US5] Add the `@browser` scenario "The owner hands the mockup on" to `e2e/features/research.feature`, with steps in `e2e/steps/research.steps.mjs`. The scenario covers:
  - Continue to Polish raises `handoff` with `to: "polish"` and the current round.
  - The menu's Skip to Visual Stack Review raises `handoff` with `to: "review"`.
  - Escape and a click outside close the menu.
  - After a hand-off, Regenerate still raises a request.

  Run it and confirm it fails.
- [ ] T033 [US5] Build the hand-off split button and menu in `plugins/vstack/skills/research/assets/board.html`:
  - Continue to Polish is the primary action, and Skip to Visual Stack Review is in the menu. Each raises `handoff` with data-model.md `Request.to` and `Request.round`.
  - Keyboard support: ArrowDown opens the menu and Escape closes it.
  - The confirmation note "Polish is starting in {agent}." or "Review is starting in {agent}.", and an error note with Try again when a save fails.
- [ ] T034 [US5] Write *Step 4, Hand-off* in `plugins/vstack/skills/research/SKILL.md`:
  - Copy the round to `handoff/<subject>-round-<n>.html`.
  - For `review`, follow `../review/SKILL.md` on that file.
  - For `polish`, follow `../polish/SKILL.md` with that file as the target, opened by its `file://` URL, with `delivery` set to `build`.
  - Keep the board served. On a pull host, resume the research wait afterwards.
  - Write nothing to a tracked path unless the owner asks (FR-063).

**Checkpoint**: Every story passes on its own and in sequence.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [ ] T035 Remove dead CSS and script from `plugins/vstack/skills/research/assets/board.html` that belonged to the removed wireframe parts. Run the no-sample-data check in quickstart.md §2.
- [ ] T036 [P] Add a Research section, a demo-free description and get-started lines for Claude Code and Codex to `README.md`. Update `docs/assets/stack-map.svg` and its alt text to include Research.
- [ ] T037 [P] Set `version` to `6.28.0` in `plugins/vstack/.claude-plugin/plugin.json` and `plugins/vstack/.codex-plugin/plugin.json`. Quote the README's Research sentence in both descriptions and in `.claude-plugin/marketplace.json`. Add a keyword only if the description backs it.
- [ ] T038 [P] Add the `6.28.0` entry to `CHANGELOG.md` under **Added**, written for a user.
- [ ] T039 [P] Name `research` and its board in the *Skills* paragraph of `CLAUDE.md`.
- [ ] T040 Run every command in quickstart.md §1 and §2, and fix what fails.
- [ ] T041 Drive a real run in Claude Code and in Codex, per quickstart.md §3 to §5. Record the evidence in the PR description: the elapsed times for SC-001 and SC-006, the screenshot and source counts for SC-002 and SC-003, and the reason the new e2e feature and the new unit file are needed (research.md §8).

---

## Dependencies & Execution Order

### Phases

- Setup (T001 to T003) has no dependencies. T002 and T003 run in parallel
  after T001, or alongside it.
- Foundational (T004 to T013, and T042) depends on T001:
  - T004 comes before T005, then T006 and T007.
  - T008 comes before T009, then T042.
  - T010, T011 and T012 run in parallel with the CLI and page work.
  - T013 depends on T002.
- US1 (T014 to T019, and T043) depends on the whole Foundational phase.
- US2 depends on US1's plane (T017).
- US3 depends on US2's votes (T022).
- US4 depends on US3's Build action (T025) for the full flow. Its scenario
  seeds `building`, so T026 to T030 can start once T009 is done.
- US5 depends on US4's mockup screen (T028).
- The final phase depends on every story. T036 to T039 run in parallel.

### Within each story

- Write the e2e scenario first and confirm it fails.
- Build the page work before the SKILL.md step. The SKILL.md step describes
  what the page already does.

### Story completion order

US1 → US2 → US3 → US4 → US5, then the final phase.

## Parallel Example: Setup and Foundational

```text
T002 contracts/host.md + bridge-loop.md
T003 hosts/claude.md, codex.md, grok.md
T010 e2e/support/world.mjs
T011 e2e/support/mock-agent.mjs
T012 ci.yml, CLAUDE.md Commands, CONTRIBUTING.md
```

## Parallel Example: Final phase

```text
T036 README.md + docs/assets/stack-map.svg
T037 three manifests
T038 CHANGELOG.md
T039 CLAUDE.md Skills paragraph
```

Most story tasks edit `board.html`, so they run one after another.

## Implementation Strategy

### MVP first

1. Do Setup and Foundational.
2. Do US1. The board turns an idea into real references, which can be
   demonstrated on its own.
3. Stop and validate US1 with its scenario and a real run.

### Incremental delivery

- Add US2, US3 and US4 in order. US4 completes the promised result: a mockup.
- Add US5. Then do the final phase and ship 6.28.0 in one pull request, per
  CLAUDE.md, *Releasing*.
- Nothing ships to users before the version bump. Intermediate commits on the
  branch are not releases.
