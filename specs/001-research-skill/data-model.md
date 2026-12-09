# Data Model: Research skill

All state is files under `.vstack/local/research/` in the project. The exact
JSON shapes are in [contracts/board-document.md](contracts/board-document.md).
This file covers the entities, their fields, and how a board moves between
stages.

## Files

| Path (under `.vstack/local/research/`) | Writer | Holds |
|---|---|---|
| `<subject>.json` | Page (owner keys), `research.mjs sync` (agent keys) | The board document |
| `<subject>.html` | `research.mjs start` and `sync` | The page copy the bridge serves, with the embedded assets block |
| `<subject>.seq`, `.url`, `.watching`, `.history/` | `json-bridge.mjs` | Link bookkeeping |
| `<subject>/work.json` | Agent | The agent's results, the source of truth for the agent's keys |
| `<subject>/shots/<refId>-<n>.<png\|jpg\|webp>` | Agent (capture) | Screenshots |
| `<subject>/attachments/<sha8>.<ext>` | `sync` (moved out of the document) | The owner's reference images, named by a content hash |
| `<subject>/rounds/round-<n>.html` | Agent | Mockup HTML, one file per round |
| `<subject>/handoff/<subject>-round-<n>.html` | Agent | The copy passed to Polish or Review |

## Entities

### Board (`<subject>.json`)

| Field | Type | Writer | Rule |
|---|---|---|---|
| `version` | `1` | start | The schema version |
| `subject` | string | start | A slug of up to 40 characters, `[a-z0-9-]` |
| `run` | string | start, page on Start over | A random id. The two `run` values must match for `sync` to merge |
| `stage` | enum | both, by transition | See *Stages* below |
| `lang` | `en` or `zh` | page | The language the board shows. The agent writes its text in this language |
| `brief` | Brief | page | |
| `request` | Request | page | `n` only increases |
| `handled` | integer | agent | The last `request.n` the agent acted on |
| `progress` | Step[] | agent | 3 to 5 steps |
| `references` | Reference[] | agent | 0 to 8. The board needs 1 or more to leave research |
| `note` | string | agent | One sentence when the research degraded, otherwise `""` |
| `questions` | Questions | agent | Written before `stage` becomes `rating` |
| `votes` | map refId → Vote | page | The keys must be ids of existing references |
| `answers` | Answer[] | page | 0 to 3, in question order |
| `rounds` | Round[] | agent | `n` runs 1, 2, 3 and so on with no gaps |
| `current` | integer or null | page | The round on screen. It must be the `n` of an existing round |
| `problem` | string | agent | One sentence. The page shows it with Retry. Only the agent clears it |
| `assets` | string | sync | The embedded assets revision. The page reloads when it differs |

### Brief

- `text`: free text, which may contain links.
- `attachments`: up to 4 items. Each is `{name, file}` once moved. Each is
  `{name, dataUrl}` only in the save that sent it, until `sync` moves it to
  `attachments/`.

### Reference

- `id`: `r1` to `r8`. It is stable.
- `name`: the product name.
- `title`: the pattern title.
- `why`: one line, at most 120 characters.
- `source`: an https URL. The agent has opened it and confirmed it loads.
- `x`, `y`: 0 to 100. `x` runs from familiar to exploratory. `y` runs from
  structured to open-ended.
- `tint`: optional. A hex colour for the card's placeholder.
- `shots`: 0 to 3 items of `{file, caption}`. `file` is relative to
  `<subject>/` and must stay inside it. Each file is at most 2 MB.

### Vote

- `vote`: `like` or `dislike`. An absent key means the reference is unrated.
- `comment`: optional, at most 500 characters.

### Questions

- `directions`: 3 options. The first question uses them when nothing is liked.
- `audience`: 3 options for "Who will use this first?".
- `action`: 3 options for "For that audience, what is the primary action on
  the first screen?".
- The first question's options for liked references are built by the page
  from the likes: `name · title`.

### Answer

- `{q: "lead" | "audience" | "action", a: string, custom: boolean}`.

### Round

- `n`: the round number.
- `parent`: the `n` of the round it grew from. It is `null` for round 1.
- `comment`: the owner's "What should change?" text. It is `""` for round 1
  and for an empty regenerate.
- `name`: a short label the agent gives the direction.
- `summary`: one line on what this round changed.
- `file`: `rounds/round-<n>.html`.

### Request

- `n`: an integer.
- `kind`: one of `research`, `build`, `regenerate`, `retry`, `start-over` or
  `handoff`.
- `round`: for `regenerate` and `handoff`.
- `comment`: for `regenerate`.
- `to`: for `handoff`, either `polish` or `review`.

### Step

- `{id, text, done}`. `id` is unique within `progress`. The agent ticks a
  step in `work.json` and runs `sync`. It never uses `json-bridge.mjs patch`
  on the board, because the agent does not write the board directly.

## Stages

```text
scratchpad ──Research idea (page, request research)──▶ researching
researching ──sync with references, stage rating (agent)──▶ rating
rating ──Refine / Refine now (page)──▶ refining
refining ──third answer, Build (page, request build)──▶ building
building ──sync with a new round, stage mockup (agent)──▶ mockup
mockup ──Regenerate (page, request regenerate)──▶ building
mockup ──hand-off (page, request handoff)──▶ mockup   (stage unchanged)
any ──Start over, second press (page, new run, request start-over)──▶ scratchpad
any with problem ──Retry (page, request retry)──▶ same stage; the page hides
                   the problem until the agent handles the request, and the
                   agent clears problem in work.json
```

- Back moves the page between `rating`, `refining` and `mockup` without
  sending a request. The page saves `stage` and `current` so a reload returns
  to the same screen.
- While `stage` is `building`, the page shows the build progress over the
  current round. Earlier rounds stay reachable through the round history.
- Research with no usable references ends with `problem` set, `stage` left at
  `researching`, and the Retry button. The owner may also go Back to edit the
  brief, which returns the stage to `scratchpad`.

## Validation (pure rules in `research.mjs`)

| Rule | Checks |
|---|---|
| `validateWork(work, subjectDir)` | The counts and ranges above. Every file exists, sits inside `subjectDir` and is at most 2 MB. Reference ids are unique. Rounds run 1 to N with a valid parent |
| `checkSelfContained(html)` | No external resource reference (see research.md §6) |
| `placeOnPlane(refs)` | The inset is 10 to 90, cards are a minimum distance apart, and the result is deterministic |
| `mergeWork(doc, work)` | Agent keys only, plus the attachment move. Moves `stage` only from `researching` or `building`, and only when `work.handled` equals `request.n`. Refuses on a `run` mismatch. Returns `null` when nothing changed |
| `embedAssets(pageHtml, assets)` | Replaces exactly one block. The JSON is escaped for a `<script>` element. The revision is the hash of everything except the snapshot |
