# Contract: `research.mjs`

`plugins/vstack/skills/research/assets/research.mjs` is the agent's only way
to write the board. It is plain Node ≥ 18 and uses the standard library only.
It exports its pure rules for the unit tests.

## `start`

```bash
node research.mjs start --root <project root> --subject <slug> [--fresh]
```

- Resolves the folder with `subjectDir(root, TOOL.research, subject)` and
  writes the files listed in [../data-model.md](../data-model.md).
- **No board yet**: writes `<subject>.json` with `stage: "scratchpad"`, a new
  `run` and `request: {n: 0}`. Writes `work.json` with the same `run`. Copies
  `board.html` to `<subject>.html`.
- **Board exists, no `--fresh`**: keeps the document. Re-copies the page
  only when the page copy, with its assets block removed, differs from
  `board.html`, which happens after a plugin update. Then it runs `sync` to
  re-embed the assets. This is resume (FR-070).
- **`--fresh`**: Start over. Deletes `<subject>/`. Keeps the document's
  `run`, which the page has just set. Resets the agent keys and `work.json`.
  Copies a clean page.
- Prints three lines: `json <path>`, `page <path>` and `dir <path>`.
- Exit codes: `0` on success, `2` for bad arguments, such as a slug that is
  not `[a-z0-9-]{1,40}`.

## `sync`

```bash
node research.mjs sync --json <.vstack/local/research/<subject>.json>
```

1. Reads `work.json` beside the subject folder. Validates it with
   `validateWork`. Every round file must pass `checkSelfContained`.
2. Moves any `brief.attachments[].dataUrl` in the document into
   `attachments/<sha8>.<ext>`, named by a hash of the content, and replaces it
   with `{name, file}`.
3. Builds the assets. Runs `placeOnPlane` over the references. Turns every
   screenshot and attachment into a data URI, adds every round's HTML, and
   computes `revision`.
4. If `revision` changed, writes `<subject>.html` with `embedAssets`.
5. Merges the agent keys and `assets` into the document with `mergeWork`,
   and writes the document only if it changed. Both writes are atomic,
   through `writeAtomic` in `lib/live-link.mjs`.

- Prints `synced <revision>` or `unchanged`.
- Exit codes:

| Code | Meaning | Agent action |
|---|---|---|
| `0` | Synced or unchanged | Carry on |
| `1` | Validation failed. stderr names the field and the rule, such as `references[2].x: must be 0–100` or `rounds/round-2.html: loads https://fonts.googleapis.com` | Fix `work.json` or the file, then run `sync` again |
| `2` | Bad arguments | Fix the command |
| `3` | `STARTED_OVER`: the document's `run` differs from `work.json` | Stop the current work. The next `SENT` carries `start-over` |

## Exported pure rules

| Function | Signature |
|---|---|
| `validateWork` | `(work, subjectDir) → string[]`, a list of errors. Empty means valid |
| `checkSelfContained` | `(html) → string[]`, the external references found |
| `placeOnPlane` | `(references) → {[id]: {left, top}}`, in percent |
| `mergeWork` | `(doc, work) → doc \| null`, or throws `StartedOver` |
| `embedAssets` | `(pageHtml, assets) → pageHtml`, or throws if the block is missing or appears twice |
| `assetRevision` | `(assets) → string`, a stable hash of everything except `snapshot` |
