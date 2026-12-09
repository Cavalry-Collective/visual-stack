---
name: research
description: Turn a rough product idea into a researched direction and a live HTML mockup. Opens a board in the owner's browser where they write the idea, then finds and screenshots about six real reference products, places them on a familiar-to-exploratory and structured-to-open-ended plane, lets the owner like or dislike each one, asks three questions that narrow the brief, and builds one self-contained HTML mockup the owner can regenerate with a comment, download, or hand to Polish or Review. Use when the user invokes /vstack:research or $vstack:research, asks for research, competitor or reference research, inspiration or examples for an idea, or wants to go from an idea to a first mockup. To comment on an existing page, use vstack:review. To audit an existing UI, use vstack:polish.
---

# Research

Research turns an idea into references the owner rates, three answers, and one mockup. The owner works in a board page in their own browser. You do the research and build each mockup, and the board shows your results as you write them.

## Host

Follow §0 of `../review/SKILL.md` to load the adapter for your host. This skill uses the Host ops `run`, `edit`, `background`, `watch_stream` or `watch_next`, `stop`, `web_search` and `browser_capture`, defined in `contracts/host.md`. Where the adapter says an op is not available, follow what this file says to do without it.

## Safety

- Write only inside the project. Every file this skill writes sits under `.vstack/local/research/`, which is per-machine and gitignored.
- Send nothing beyond what the host's own web tools send.
- Never type a password, a verification code or payment details, and never create an account yourself. The owner signs in or signs up in a browser window you open for them. See *Signing in to explore* below.
- Inside a product, explore without changing anything that matters: no payments, invitations, messages to other people, or deleting data. Creating sample items in the owner's new account, such as a task or a timer, is allowed.
- Write a round to a tracked path only when the owner asks for it in chat.

## How the board and you share work

The board is one JSON document, served by `lib/json-bridge.mjs`. Each key has one writer.

| Keys | Writer |
|---|---|
| `lang`, `brief`, `votes`, `answers`, `current`, `request` | The board |
| `progress`, `references`, `note`, `questions`, `rounds`, `problem`, `handled` | You, through `work.json` and `sync` |
| `stage` | The board for the moves the owner makes. `sync` for the moves to `rating` and `mockup` |

Never edit the board document. Write your keys to `<subject>/work.json` and run:

```bash
node <this skill dir>/assets/research.mjs sync --json "$R.json"
```

`sync` validates `work.json`, embeds screenshots, attached images and mockups into the page copy, and merges your keys into the document. The open tab reloads into new screenshots and rounds. Run `sync` after every change to `work.json`, and after every `SENT`.

| `sync` exit | Meaning | What you do |
|---|---|---|
| `0` | Synced, or nothing changed | Carry on |
| `1` | `work.json` or a round broke a rule. stderr names the field and the rule | Fix it and run `sync` again |
| `2` | Bad arguments | Fix the command |
| `3` | `STARTED_OVER`. The owner pressed Start over | Stop the current work. The next `SENT` carries `start-over` |

The exact shapes of the document and `work.json` are in `specs/001-research-skill/contracts/board-document.md` in the plugin's repository. The rules `sync` checks:

| Key | Rule |
|---|---|
| `progress` | 3 to 5 steps of `{id, text, done}`, or none |
| `references` | Up to 8. `id` is `r1` to `r8`. `name`, `title`, and `why` of at most 120 characters. `source` is an https URL you opened. `x` and `y` run from 0 to 100. `shots` holds up to 6 `{file, caption}`, each file inside the subject folder and at most 2 MB. `tint` is an optional hex colour for a card with no screenshot |
| `questions` | `directions`, `audience` and `action`, 3 options each. Required before `stage` becomes `rating` |
| `rounds` | `{n, parent, comment, name, summary, file}`. `n` runs 1, 2, 3 with no gaps. `parent` is `null` for round 1. `file` is `rounds/round-<n>.html` |
| `note`, `problem` | One sentence each, or `""` |
| `handled` | The `request.n` you finished last |
| `stage` | `rating` or `mockup`, or left out. It takes effect only when `handled` equals the board's `request.n` |

Set `handled` last, in the same edit that finishes the request.

## Language

The board reads in English or Chinese, and saves the owner's choice as `lang`, either `en` or `zh`. Read `lang` from the board document on every `SENT`. Write every string the board shows in that language: progress steps, pattern titles, reasons, question options, notes, problems, round names and summaries, and the mockup's own copy. A product name stays as the product spells it.

## Step 1: Open the board

1. Name the subject: a slug of up to 40 characters of `a-z`, `0-9` and `-`, taken from the idea named in chat, such as `client-portal`. If chat names no idea, use `idea-YYYYMMDD-HHMM`. A new idea gets a new subject. The same idea resumes its board.
2. Start the board from the project root:

   ```bash
   node <this skill dir>/assets/research.mjs start --root . --subject <slug>
   ```

   It prints `json`, `page` and `dir` lines. Below, `$R` is the `json` path without `.json`, and `$D` is the `dir` path. Run again on an existing board, `start` keeps it and reopens it at the last saved stage.
3. Serve the page with Host op `background`. It opens in the owner's browser:

   ```bash
   LIB=<this skill dir>/../../lib
   node "$LIB/json-bridge.mjs" serve --json "$R.json" --template "$R.html" --tool research --port 0 --host <host id>
   ```

   Pass your Host profile's `id`, such as `claude` or `codex`, so the board names your agent. Give the owner the whole URL it prints, because the token is part of it.
4. Arm the watcher, passing the seq the server printed. Use the watch op your Host profile's `capabilities.watch` names:

   | `capabilities.watch` | Host op | Command |
   |---|---|---|
   | `stream` | `watch_stream` | `node "$LIB/json-bridge.mjs" watch --json "$R.json" --stream --tool research --seq <seq>` |
   | `pull` | `watch_next` | `node "$LIB/json-bridge.mjs" watch --json "$R.json" --tool research --next --timeout 25 --seq <seq>` |

   A bounded wait ends with a `WAIT` line. Run the command on that line to wait again, after you have acted on the event. How the link behaves is in [`contracts/bridge-loop.md`](../../contracts/bridge-loop.md).
5. If the owner already wrote the idea in chat, tell them the board is open and that they can paste it there. Do not research until the board sends `research`.

## Step 2: Handle each event

| Event | Condition | What you do |
|---|---|---|
| `SENT` | `request.n` is greater than `handled` | Act on `request.kind`, from the table below |
| `SENT` | `request.n` is not greater than `handled` | Run `sync`. Write nothing in chat. The owner voted, commented, answered or switched language |
| `CLOSED` | | Say the link is closed. The document keeps everything the owner sent. When the owner asks to continue, run Step 1 again with the same subject |

| `request.kind` | What you do |
|---|---|
| `research` | Step 3 |
| `build` | Step 4, round 1 |
| `regenerate` | Step 4, the next round from `request.round` with `request.comment` |
| `retry` | Repeat the step that set `problem`. Clear `problem` in `work.json` and set `handled` |
| `start-over` | Stop the research or build in progress, and discard its results. Run `start --fresh` with the same subject. It deletes the old screenshots, attachments and rounds, and resets `work.json` |
| `handoff` | Step 5 |

Keep waiting until `CLOSED`, and do not end the turn while the board is open.

## Step 3: Research

1. Run `sync` first. It moves any images the owner attached out of the document and into `$D/attachments/`. Read the brief: `brief.text` and the attached image files.
2. Write 3 to 5 `progress` steps, such as "Explore the domain", "Compare solutions" and "Capture screenshots", and run `sync`. Tick each step, then run `sync`, as you finish it.
3. Find 4 to 8 references relevant to the idea with Host op `web_search`. Aim for six to eight. Mix two kinds:
   - **Real products** the audience already uses.
   - **Design concepts** from Dribbble, Behance or Mobbin that show a pattern no shipped product does yet. Name the shot's title, and put its author in the caption.
   
   Open each `source` and confirm it loads. Add each reference to `references` as you find it, with `name`, `title`, `why`, `source`, `x` and `y`, and run `sync`. The board lists them by name while you work.
   - `x` runs from familiar (0) to exploratory (100).
   - `y` runs from structured (0) to open-ended (100).
   - `why` is one line on why the reference matters to this idea.
4. **Explore each reference's product, and capture its real screens.** Follow *Exploring a reference* below. Each real product gets three to six screenshots, each a different screen or state. A design concept gets its shot images, one to three.
5. Write `questions`, three options each, for this idea and this audience:
   - `directions`: three alternative directions, used when the owner likes nothing.
   - `audience`: three answers to "Who will use this first?".
   - `action`: three answers to "For that audience, what is the primary action on the first screen?".
6. In one edit, set `stage` to `rating` and `handled` to `request.n`. Run `sync`. The board shows the plane.

### Exploring a reference

Research is only as good as its screens. The owner needs to see what using each product is like, so a homepage or a feature list does not count.

1. **Find the product's own screens.** Try these sources in order, and use every one that works:
   1. The web app itself, opened in a browser.
   2. The product's App Store or Mac App Store screenshots, from the iTunes lookup API's `screenshotUrls` and `ipadScreenshotUrls`.
   3. Its Google Play screenshots.
   4. Product screenshots and GIFs in its help centre, docs or changelog.
   5. A walkthrough video's frames, when nothing else shows the screen.
2. **Sign in where it matters.** When the product's real screens sit behind a sign-in or a free sign-up, and the product is one of the strongest references, ask the owner. See *Signing in to explore*.
3. **Walk the core flow, not just the first screen.** In a web app, click through it the way a new user would, and capture these where the product has them:
   - first run or onboarding;
   - the main screen, empty and with content;
   - the core action in progress, such as a running timer or an open editor;
   - the result of that action, such as a finished session, a report or a history;
   - settings or customisation that shape the experience.
4. **Capture each screen as a file** at 1440 × 900 for a web app, or at the store image's own size, into `$D/shots/<id>-<n>.<ext>`. Keep each file under 2 MB. Caption each with the screen's name and what it shows, such as "Running timer with the current task".
5. **Look at every image before you add it.** Drop one that shows a sign-in wall, a cookie banner, a parked domain, a loading spinner, or marketing copy with no screen. Close cookie banners and pop-ups before you capture.
6. **Check the set before Step 3.5.** Every real product has at least three distinct screens. If one does not, try the next source, or replace it with a reference that does. Say in `note` which products could only be shown from their store listing.

### Signing in to explore

1. Pick the references worth signing in to: the ones whose core screens you cannot see otherwise, up to four.
2. Ask the owner in chat, in one message. Name each product, why its signed-in screens matter, and that you will open a window where they sign in or sign up themselves, with Google sign-in where offered.
3. On the owner's yes, open a visible browser window for each product, using the same browser tool as the captures, such as Playwright with `headless: false`. Wait until the owner says they are in, or until the page shows the signed-in app.
4. Save the signed-in session, such as Playwright's `storageState`, to `$D/sessions/<id>.json`, and explore with it as in *Exploring a reference*.
5. Delete `$D/sessions/` when research ends. Tell the owner which accounts now exist, so they can delete any they do not want.

If the owner says no, or a sign-in fails, use the product's store and help-centre screens instead.

### When research comes up short

- **Fewer than four relevant references.** Show the ones you found. Set `note` to one sentence saying why the set is small.
- **None.** Leave `references` empty and `stage` out. Set `problem` to one sentence saying nothing relevant was found, and set `handled`. The board asks the owner for more detail or links, and offers Retry.
- Never pad the set with invented references or sample data.

### When a capture is blocked

- Skip a page you cannot capture, and use the next source in *Exploring a reference*, or another reference.
- A product that blocks automated browsers can still be shown from its store listing or help centre.

### When an op is missing

- **No `web_search`.** Propose references from what you know. Open each source with `browser_capture` or a page read to confirm it exists. Set `note` to "References were not found by a live search.", in the board's language.
- **No `browser_capture`, or no way to save a capture as a file.** Leave `shots` empty, and give each reference a `tint`. Each card shows a plain placeholder. Set `note` to "No screenshots: <reason>.", in the board's language.

## Step 4: Build and regenerate

Build one self-contained HTML mockup per round.

1. Read the inputs: the brief and attached images, every vote and comment in `votes`, the three `answers`, and for a regenerate the parent round's HTML and `request.comment`.
   - The lead pattern, which is the first answer, sets the layout. Liked references are what the owner wants more of. Disliked references and their comments are what the design avoids.
   - The audience and the primary action decide the first screen.
2. Write 3 `progress` steps for the build, such as "Plan layout", "Compose HTML" and "Prepare preview", replacing the research steps, and run `sync`. Tick them as you go.
3. Write `$D/rounds/round-<n>.html`, where `n` is the next round number.
   - One file. Inline CSS and inline scripts are allowed, so tabs, menus and forms work when clicked.
   - Nothing external may load: no web fonts, CDN scripts, remote images, `@import` or `url(http…)`. Use system fonts, inline SVG and data URIs. A plain `<a href>` link is allowed.
   - Real copy for this idea, in the board's language. No lorem ipsum.
4. Add the round to `rounds`: `n`, `parent` (`null` for round 1, otherwise `request.round`), `comment` (`request.comment`, or `""`), a short `name` for the direction, and a one-line `summary` of what this round changed. In the same edit, set `stage` to `mockup` and `handled` to `request.n`. Run `sync`.
5. If `sync` exits `1`, fix the file it names and run `sync` again.

For a regenerate, build from `request.round`, not from the newest round. Change what the comment asks for and keep the rest. An empty comment means a visibly different variation of that round: a different layout, palette or type, not a small tweak.

If a build fails, leave the previous round as it is, set `problem` to one sentence saying what went wrong, and set `handled`. The board keeps the previous round on screen and offers Retry.

## Step 5: Hand off

When `request.kind` is `handoff`:

1. Copy round `request.round` to `$D/handoff/<subject>-round-<n>.html`. The unique file name keeps the next skill's working files apart from other boards.
2. Set `handled` to `request.n` and run `sync`.
3. Start the chosen skill in this session, on that file:
   - `request.to` is `review`: follow `../review/SKILL.md` on the file.
   - `request.to` is `polish`: follow `../polish/SKILL.md` with the file as the target, opened by its `file://` URL, with `delivery` set to `build`. Polish makes the approved changes in that copy.
4. Keep the research board served. On a `stream` host, its watcher stays armed. On a `pull` host, resume the research wait from its last `WAIT` line when the other skill's loop ends.

Write nothing to a tracked path unless the owner asks in chat.

## Files

All under `.vstack/local/research/`:

| Path | Holds |
|---|---|
| `<subject>.json` | The board document |
| `<subject>.html` | The page copy the bridge serves, with the embedded screenshots and rounds |
| `<subject>/work.json` | Your results, the source of truth for your keys |
| `<subject>/shots/` | Screenshots |
| `<subject>/attachments/` | The owner's images, moved out of the document by `sync` |
| `<subject>/rounds/round-<n>.html` | One mockup per round |
| `<subject>/handoff/` | Copies passed to Polish or Review |
