# Phase 0 Research: Research skill

Each section records a decision, why it was chosen, and what else was
considered. The spec's clarifications are inputs here and are not reopened.

## 1. How the board and the agent talk

**Decision**: Serve the board with `lib/json-bridge.mjs`, as Polish does, with
`--tool research`. Add `research: 'research'` to `TOOL` in `lib/workdir.mjs`.
Arm `watch --stream` or `watch --next`, whichever the profile's
`capabilities.watch` names.

**Rationale**: The bridge already provides the link dot, the idle close, the
history, pull and stream delivery, and the token. `json-bridge.mjs` refuses an
unknown `--tool`, so the new tool name is required.

**Alternatives considered**:

- `review-server.mjs`. It serves a page under review, not an app page.
- A new server. It would duplicate the live-link invariants that
  `lib/live-link.mjs` exists to share.

## 2. Who writes what in the document

**Decision**: Each key in the board document has exactly one writer.

- The page writes the owner's keys: `brief`, `votes`, `answers`, `current`,
  `request`, `run`, and the stage moves the owner makes.
- The agent never edits the document directly. It writes its results to
  `<subject>/work.json`, and `research.mjs sync` merges the agent's keys into
  the document: `progress`, `references`, `questions`, `rounds`, `problem`,
  `note`, `handled`, `assets`, and the stage moves the agent makes.
- `sync` moves `stage` to `rating` or `mockup` only when `work.handled` equals
  `request.n`, meaning the agent has finished the request on hand. A stale
  `stage` in `work.json` therefore cannot end a build that has only just been
  asked for.
- There are two exceptions to single ownership:
  - `sync` replaces `dataUrl` with `file` in `brief.attachments`. The file is
    named by a hash of its content, so a repeat move writes the same file.
  - On Start over, the page saves a document with the agent keys emptied. The
    new `run` makes them void anyway, and the board must not show the old
    references while the agent catches up.
- `sync` is idempotent. The agent runs it after every change to `work.json`
  and after handling every `SENT`.

**Rationale**: The page posts the whole document on every save. A page holding
a copy pushed a second earlier could overwrite an agent result. With
`work.json` as the source of truth for the agent's keys, the next `sync` heals
any overwrite. Because `sync` writes nothing when nothing changed, it causes no
extra push.

**Alternatives considered**:

- The agent patches the document in place, as Polish does. Polish's page
  rarely saves while the agent writes. Research saves on every vote while the
  agent may still write, so the race is real.
- A server-side merge in the bridge. That would change a shared engine for one
  skill.

## 3. Requests and quiet saves

**Decision**: The page saves on every deliberate act, such as a vote, a
comment when the field loses focus, an answer, or a moved stage. Only an act
that needs the agent raises `request.n` and sets `request.kind`. The agent
acts on a `SENT` only when `request.n > handled`. Otherwise it only runs
`sync`, and it writes nothing in chat.

**Rationale**: Votes must survive a closed tab (FR-035), so they cannot wait
for Refine. A quiet `SENT` costs one cheap wake. This matches the project's
"quiet on review sends" practice.

**Alternatives considered**:

- Keeping votes only in the browser until Refine. The bridge's origin changes
  on every serve, because the port changes, so browser storage does not
  survive a closed tab and a re-serve.

## 4. Unsent text

**Decision**: Text the owner has not sent is kept in `sessionStorage`, keyed
by the bridge document name. That covers the scratchpad text and images, an
open comment, a written answer and the "What should change?" note. On reload
the page restores it in place, with no notice. Start over is the only way to discard it.

**Rationale**: Saving every keystroke would wake the agent per character. A
reload is the case FR-011 names, and `sessionStorage` survives it.

**Alternatives considered**:

- IndexedDB, as in the wireframe. The board document replaces it as the
  durable store, and a second store would disagree with the first after a
  Start over.

## 5. How screenshots, images and mockups reach the page

**Decision**: Embed them into the page copy. `research.mjs sync`:

1. Reads every file the document names: screenshots, attachments and round
   HTML.
2. Writes them into one block in `<subject>.html`:
   `<script type="application/json" id="research-assets">`. The block holds
   data URIs for images, HTML strings for rounds, the plane placements, a
   snapshot of the document, and a `revision` hash.
3. Writes the page first, then sets `assets` to the new revision in the
   document.

When a push carries an `assets` value different from the page's embedded
`revision`, the page reloads. The bridge re-reads the template on every
`GET /`, so the reload shows the new copy. Polish's start page reloads into its
report the same way.

The revision covers images, rounds and placements, not the snapshot. A vote
therefore never causes a reload. During research, the found list shows names
and hosts from the document as text. The one `sync` with screenshots runs when
research is done.

**Rationale**:

- The self-contained rule. The page copy works over http, opened off disk, and
  inlined into an Artifact. A data URI makes no request.
- The bridge serves no files. Adding a file route would make the page depend
  on a live server.
- Images in the JSON document would be re-posted with every vote, would count
  against the 8 MB save cap, and would be copied into every history version.

**Alternatives considered**:

- A `/files/<path>` route in the bridge. It breaks off-disk and Artifact use,
  and widens a shared engine.
- Images inline in the document. Rejected for the size reasons above.

## 6. Showing a mockup safely

**Decision**: The page renders a round from its embedded HTML in an iframe
with `srcdoc`. The frame is sandboxed with
`allow-scripts allow-popups allow-popups-to-escape-sandbox` and never
`allow-same-origin`. Before rendering, the page puts a CSP `<meta>` at the
start of the mockup's `<head>`:
`default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; form-action 'none'`.

`sync` also refuses a round that references an external resource, through a
pure rule: `checkSelfContained`. Examples are `src` or `href` to http(s) on
`script`, `link`, `img`, `iframe`, `source` or `video`, `url(http…)` and
`@import`. Ordinary `<a href>` links are allowed and open in a new tab.

**Rationale**:

- This applies the clarification that a mockup may run its own scripts.
- A frame without `allow-same-origin` has an opaque origin. It cannot read the
  board, its token or its storage.
- The CSP blocks network requests from inside the frame, which meets FR-056.
- The `sync` check catches the problem at the agent, before the owner sees a
  broken mockup.

**Alternatives considered**:

- No scripts, as in the wireframe. The owner could not try tabs or menus in
  place.
- A served mockup URL. It breaks off-disk use.

## 7. Plane placement

**Decision**: The agent gives each reference `x` and `y` from 0 to 100:

- `x` runs from familiar (0) to exploratory (100).
- `y` runs from structured (0) to open-ended (100).

A pure rule, `placeOnPlane(references)`, maps these into a safe inset of 10 to
90, so cards clear the axis labels. It then separates cards closer than a
minimum distance by nudging them apart along the axis with more room. It is
deterministic. `sync` writes the result as `placements` in the assets block.

**Rationale**: The wireframe hand-tuned its positions so that cards cleared the
labels. Real research needs that done by a rule, and a rule can be unit-tested.

**Alternatives considered**:

- Placement in the page. It cannot be unit-tested without a browser.
- Free positions. These overlapped in the wireframe until they were tuned.

## 8. Tests

**Decision**:

- Unit tests go in `skills/research/tests/research.mjs`. They are grouped by
  rule: `placeOnPlane`, `checkSelfContained`, `embedAssets` (escaping,
  idempotent replace, revision stability), `mergeWork` (key ownership,
  run mismatch, no write when nothing changed), and `validateWork` (counts,
  ranges, files inside the subject folder, size cap).
- One new e2e feature, `e2e/features/research.feature`, with one `@browser`
  scenario per story. The mock agent is the test itself. It writes `work.json`
  and runs `research.mjs sync`, which is the session's whole surface.
  Screenshot fixtures are tiny PNGs created in the scenario's temp folder, so
  no sample data ships in the plugin.
- Reload and draft restore are tested once, inside Story 1. Phone width is
  tested once, inside Story 4.
- `startReportServer` in `e2e/support/world.mjs` is extended to take a
  `tool`, and is not copied.

**Rationale**: No existing feature covers this flow. `report.feature` is
Polish's flow, and the review features drive `review-server.mjs`. This
justification goes in the PR description, as the test rules require. The host
matrix runs the new feature under both hosts with no extra work.

## 9. Web search and capture through Host ops

**Decision**:

- Add an optional op, `web_search(query) → results`, to `contracts/host.md`.
  Map it in each adapter:
  - Claude Code: WebSearch, with WebFetch to read a page.
  - Codex: its web search tool when enabled. Otherwise it is not available.
  - Grok Build: its web search tool.
- State in `browser_capture` that Research needs a capture saved as a file. In
  each adapter, name the route that saves one: a headless browser such as
  Playwright when the project has it, or the installed Chrome run with
  `--headless --screenshot=<file> --window-size=1440,900 <url>`.
- No profile flag. The page does not change with the capability. The agent
  writes a one-line `note` when it degrades.

Where an op is missing, the SKILL.md says what to do:

- **No `web_search`**: Propose references from what the agent knows. Open each
  source with `browser_capture` or a fetch to confirm it exists. Write the
  `note` "References were not found by a live search."
- **No `browser_capture`**, or a capture that cannot be saved: Leave
  `shots` empty. The card shows a plain placeholder. Write the `note` "No
  screenshots: <reason>."

**Rationale**: This keeps the layering rule. SKILL.md names ops, and only
adapters name tools.

## 10. Sign-in walls and site behaviour

**Decision**:

- The agent captures public pages only.
- It never enters credentials, never signs up for a trial, never creates an
  account and never submits a form.
- If a reference matters and a sign-in blocks it, the agent asks the owner in
  chat to sign in with `user_browser`, where the adapter provides it. A
  capture from that tab is used only if the adapter can save it as a file.
  Otherwise the reference keeps its link and a placeholder, or the agent
  replaces it.

**Rationale**: This follows the repo's sign-in rule (Polish, *Signing in*) and
the out-of-scope list.

## 11. Hand-off

**Decision**: When `request.kind` is `handoff`:

1. Copy the round to `<subject>/handoff/<subject>-round-<n>.html`, so the
   subject name is unique for the next skill.
2. Start the chosen skill in the same session:
   - `review`: follow `skills/review/SKILL.md` on that file.
   - `polish`: follow `skills/polish/SKILL.md`, with that file as the target.
     Polish opens it by its `file://` URL, and `delivery` is `build`, so the
     approved changes are made to the copied file.
3. The research board stays served:
   - On a stream host, its watcher stays armed.
   - On a pull host, the agent resumes the research wait when the other
     skill's loop ends.

The board shows "Polish is starting in {agent}." or "Review is starting in
{agent}." when the save succeeds.

**Rationale**:

- Reuses the real skills, so there is no embedded workspace copy to drift.
  The wireframe's gzip copy of `workspace.html` is removed.
- A unique file name keeps Review's per-subject state apart across boards.

**Alternatives considered**:

- The wireframe's blob-URL Review tab. It ties the review to this tab, and it
  embeds an engine copy that must be re-embedded on every engine change.

## 12. Subject names and resume

**Decision**:

- The subject is a slug of up to 40 characters from the idea named in chat,
  for example `client-portal`. If chat names none, it is
  `idea-YYYYMMDD-HHMM`.
- `research.mjs start` is safe to run twice:
  - With an existing document, it keeps the document and re-copies only a
    page whose shell is out of date, then runs `sync`.
  - With `--fresh`, which Start over uses, it deletes `<subject>/`, keeps the
    page's new `run`, resets `work.json`, and copies a clean page.

**Rationale**: FR-070 says to reopen at the last stage. Clarification 4 says
Start over deletes the old files.

## 13. Copy and language

**Decision**: English and Chinese, as in Polish.

- The language switch is the shell's EN / 中文 control. The page listens
  with `VSShell.onLang` and re-renders the current screen.
- All board copy goes in one `STR` table near the top of the page script.
  Each entry is a pair, `[en, zh]`, as in Polish's start page.
- The agent's name comes from `window.__VSTACK_HOST__.name`, through an
  `{agent}` placeholder.
- The page writes `lang`, `en` or `zh`, into the document on every save. A
  language switch alone also saves, so the agent knows the language before
  the next request.
- The agent writes every string it shows on the board in the saved `lang`.
  A reference's product name stays as the product spells it.

**Rationale**: The owner confirmed English and Chinese (clarification 3).
Polish's start page and report already read in both, through the same shell
switch, so the board matches them.

**Alternatives considered**:

- English only, with a later copy change. The owner rejected it.
- Agent text stored in both languages, as Polish's report does. The research
  text is written once per run, and a language switch mid-run is rare, so the
  agent writes one language and the page labels stay bilingual.

## 14. What leaves the wireframe

| Wireframe part | Board |
|---|---|
| `#product-views` sample JSON, `refs`, `#study-styles`, `study()`, `SAMPLE_NOTE`, `sampleCaption` | Removed. Cards use the first screenshot or a placeholder. |
| Timed `transition()` progress | Driven by `progress` and the found list in the document. |
| `build()`, `variantHtml()`, `makeRound()`, `readSteer()`, palettes | Removed. Rounds come from the agent. |
| "Mockup polish" quick-fix screen, `polishPrefs` | Removed. Continue to Polish hands off. |
| `#review-shell` gzip workspace, `openReview()` blob tab, handed dialog | Removed. Review hands off to the agent. |
| IndexedDB draft | Replaced by the board document and `sessionStorage` for unsent text. |
| BroadcastChannel notice for another tab | Kept, and keyed by the document name. |
| Vote values "More like this", "Less like this" and "Steer" | Normalised to `like` and `dislike`. |
| Shell regions | Re-stamped from `lib/shell/`. Page controls stay in `vstack:slot` blocks. |
