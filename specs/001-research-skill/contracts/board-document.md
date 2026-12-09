# Contract: the research board document

This file defines the JSON that the board page and the agent exchange through
`lib/json-bridge.mjs`. Field rules are in [../data-model.md](../data-model.md).

## Ownership

| Keys | Written by | How |
|---|---|---|
| `lang`, `brief`, `votes`, `answers`, `current`, `request`, `run` (on Start over) | Page | `POST /save` of the whole document |
| `progress`, `references`, `note`, `questions`, `rounds`, `problem`, `handled`, `assets` | Agent | `<subject>/work.json`, then `research.mjs sync` |
| `stage` | Both | The page makes the moves it starts. `sync` makes the moves to `rating` and `mockup` |
| `version`, `subject` | `research.mjs start` | Once |

The page MUST send back the agent keys unchanged from the last push it
received. There are two exceptions. On Start over, the page empties the agent
keys along with the new `run`. `sync` replaces `dataUrl` with `file` in
`brief.attachments`. `sync` re-applies the agent keys from `work.json` on every run, so an
overwrite from a stale page copy is repaired on the next run.

## Example, at the mockup stage

```json
{
  "version": 1,
  "subject": "client-portal",
  "run": "k3v9q2",
  "stage": "mockup",
  "lang": "en",
  "brief": {
    "text": "A portal where agency clients see project progress and approve work.",
    "attachments": [{ "name": "whiteboard.jpg", "file": "attachments/3f9a1c2e.jpg" }]
  },
  "request": { "n": 3, "kind": "build" },
  "handled": 3,
  "progress": [
    { "id": "explore", "text": "Explore the domain", "done": true },
    { "id": "compare", "text": "Compare solutions", "done": true },
    { "id": "capture", "text": "Capture screenshots", "done": true }
  ],
  "references": [
    {
      "id": "r1",
      "name": "Basecamp",
      "title": "Project dashboard",
      "why": "Gathers milestones and client-visible updates in one place.",
      "source": "https://basecamp.com/",
      "x": 22, "y": 30,
      "shots": [{ "file": "shots/r1-1.webp", "caption": "Project home" }]
    }
  ],
  "note": "",
  "questions": {
    "directions": ["A simpler overview", "A more guided experience", "More room to explore"],
    "audience": ["Clients checking progress", "The agency team", "A client's finance contact"],
    "action": ["Approve a deliverable", "See what changed", "Ask a question"]
  },
  "votes": { "r1": { "vote": "like", "comment": "The update feed is the part I want." } },
  "answers": [
    { "q": "lead", "a": "Basecamp · Project dashboard", "custom": false },
    { "q": "audience", "a": "Clients checking progress", "custom": false },
    { "q": "action", "a": "Approve a deliverable", "custom": false }
  ],
  "rounds": [
    { "n": 1, "parent": null, "comment": "", "name": "Update feed", "summary": "Leads with this week's updates and one approval.", "file": "rounds/round-1.html" }
  ],
  "current": 1,
  "problem": "",
  "assets": "9f2c1e7a"
}
```

The values above illustrate the shape for this contract. The shipped skill
contains no references, screenshots or mockups.

## `work.json`

`work.json` has the same agent keys as the board, plus `run`. `sync` copies
`progress`, `references`, `note`, `questions`, `rounds`, `problem` and
`handled` as they are. It moves `stage` only to `rating` or `mockup`, only
from `researching` or `building`, and only when `work.handled` equals
`request.n`. The agent therefore sets `handled` last, in the same edit that
finishes the request.

## Embedded assets block, in `<subject>.html`

```html
<script type="application/json" id="research-assets">
{"revision":"9f2c1e7a",
 "placements":{"r1":{"left":27.6,"top":34.0}},
 "shots":{"shots/r1-1.webp":"data:image/webp;base64,…"},
 "attachments":{"attachments/3f9a1c2e.jpg":"data:image/jpeg;base64,…"},
 "rounds":{"1":"<!doctype html>…"},
 "snapshot":{ …the board document at this revision… }}
</script>
```

- The JSON is escaped for a `<script>` element: every `<` becomes `<`.
- The block in the clean `board.html` is `{"revision":""}`.
- The page reloads when a pushed `assets` value is not equal to `revision`.
- Opened without a bridge, for example off disk or as an Artifact, the page
  renders `snapshot` read-only. The scratchpad says to ask the agent to open
  the board.

## Watcher events, as the skill handles them

| Event | Condition | Agent action |
|---|---|---|
| `SENT` | `request.n > handled` | Act on `request.kind`. See the table below |
| `SENT` | `request.n <= handled` | Run `sync`. Nothing else, and no chat reply |
| `CLOSED` | | Say that the link is closed. The document keeps every sent action |

| `request.kind` | Agent action |
|---|---|
| `research` | Write every board string in `lang`. Run `sync` to move any attachments out of the document. Research, ticking `progress` and adding to the found list as you go. Capture, write `questions`, set `stage: "rating"` in `work.json`, and run `sync`. Set `handled` |
| `build` | Build round 1 into `rounds/round-1.html`. Add it to `rounds`, set `stage: "mockup"`, and run `sync`. Set `handled` |
| `regenerate` | Build round N+1 from `request.round` with `request.comment`. Then continue as for `build` |
| `retry` | Repeat the step that set `problem`. Clear `problem` in `work.json` |
| `start-over` | Stop the work in progress. Run `research.mjs start --fresh`, then `sync` |
| `handoff` | Copy the round to `handoff/`. Start `vstack:polish` or `vstack:review` on it. Keep the board served |
