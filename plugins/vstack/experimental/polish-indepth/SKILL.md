---
name: polish-indepth
description: Experimental in-depth mode for Visual Stack Polish. Maps a whole site or web app into its pages, modals, popups and slide-in panels, and into the workflows people come to finish. Reviews every screen and every workflow the owner leaves switched on, each with its own agent, and merges the findings into one Polish report. Read by vstack:polish when the owner turns on In depth; not a skill of its own.
---

# Polish in depth (experimental)

A normal Polish round audits a product in one pass. On a whole site or a large web app, that pass reaches a few screens and returns few findings. In-depth mode maps the product first and gives each part its own agent, in two modes:

| Mode | Asks | Each agent |
|---|---|---|
| **Screens** | Is each screen right? | Reviews one screen against the level's checks. |
| **Workflows** | Can people finish what they came to do? | Walks one journey from where it starts to where it should end, and finds the step where people drop out. |

The owner selects Pages, Workflows or Both on the start page, beside the In depth switch. The map covers only the selected scope. Every page in the run displays the same step rail: Level, Map, Review and Report.

Polish reads this file when the answers file's `indepth` is `"pages"`, `"workflows"` or `"both"`. `true`, written when the owner asks in chat, means `"both"`. Follow `../../skills/polish/SKILL.md` as usual, with these changes:

| Polish step | In depth |
|---|---|
| Step 1 and Step 2 | Unchanged. |
| Step 3 | Replaced by Steps A to C below. |
| Step 4 | Replaced by Step D below. The report opens with the first findings and grows as the rest return. |
| Step 5 and later rounds | Unchanged, except *Later rounds* below. |

`$R`, `$LIB`, the watcher and *Show progress* are Polish's. Keep serving the page and answering watcher events yourself while subagents work.

## Step A: Build the site map

Show progress while you map, as in *Show progress* in Polish. Name the tasks after the work, such as "Read the routes", "Walk the navigation", "Open popups and panels" and "Find the workflows".

Map only what `indepth` covers, so the owner waits less:

| `indepth` | Map |
|---|---|
| `pages` | The pages and what opens on them. Skip *Find the workflows*. |
| `workflows` | The workflows, and only the screens their steps pass through. |
| `both` | Everything below. |

### Find the pages

1. If the code is in this repo, read the router first: file-based routes, a route table or a sitemap generator. It is the most complete list.
2. On a live site, read `/robots.txt` and the sitemaps it names, or `/sitemap.xml`.
3. Walk through the product. Open the target with `browser_capture`, evaluate `assets/survey.js` in the tab, and follow the `links` it returns in breadth-first order. Never open any links in `skipped`: they sign out or delete records. List the skipped links in the chat reply.
4. Stop at three links from the start or 200 pages, whichever comes first. Say in chat where you stopped.
5. Group pages that share one layout into one screen, such as blog posts or product pages. Give it `count`. Check only one of them, the one with the longest content. The map says so on the screen's row.
6. Leave out a page that fails to load. List each one, with its status, in the chat reply.

### Find what opens on each page

1. Read `triggers` and `overlays` from `survey.js` on every page you keep.
2. Open each trigger whose `submits` and `risky` values are both `false`. Record what opens, then close it using Escape or its close button.
3. Also open the menu at phone width, any cookie or consent banner, and any toast a safe action shows.
4. Never open a trigger that submits, pays, deletes, signs out or sends a message during mapping. Workflows perform submissions later, in Step C.
5. Record an overlay that appears on many pages, such as the site menu, once, under the first page that shows it.

If the target requires signing in, follow *Signing in* in Step 3 of Polish.

### Find the workflows

A workflow is a journey someone comes to finish, such as signing up, buying, booking, getting in touch or finding an answer.

1. Start from what the product asks people to do: the main calls to action, the navigation, and every form in `survey.js`'s `forms`.
2. Name each journey after its outcome, in the visitor's words, such as "Buy a shirt" or "Get in touch".
3. List its steps as screens on the map, from where people start to where the outcome shows.
4. Keep the journeys that matter most to the product, usually three to eight.
5. On a content site with no forms, the journeys are about finding things, such as "Find the download" or "Read the guide".

### Write the map

1. Take a preview of every screen while you map it: a screenshot at desktop size, with any overlay open, 400 px wide, as a JPEG at quality 60. Put it in the screen's `shot` as a `data:` URL. The map shows it in the preview beside the map when the pointer rests on the screen's row or on a workflow step, and inside the row on a phone.
2. Copy `assets/site-map.html` over `$R.html`.
3. Write `sitemap` to the answers file, and set `stage` to `map`. Keep every other key. The open tab reloads into the map when `stage` changes, so write the HTML first.

```json
{
  "stage": "map",
  "sitemap": {
    "origin": "https://example.com",
    "screens": [
      {
        "id": "s-home", "kind": "page", "path": "/",
        "title": {"en": "Home", "zh": "首页"}, "shot": "data:image/jpeg;base64,…",
        "children": [
          {"id": "s-signin", "kind": "modal", "title": {"en": "Sign in", "zh": "登录"},
           "open": "Click Sign in in the top bar.",
           "note": {"en": "Opened from the top bar on every page.", "zh": "每个页面顶栏都能打开。"}},
          {"id": "s-blog-post", "kind": "page", "path": "/blog/how-we-ship", "count": 42,
           "title": {"en": "Blog post", "zh": "博客文章"}}
        ]
      }
    ],
    "workflows": [
      {
        "id": "w-signin", "title": {"en": "Sign in", "zh": "登录"},
        "goal": {"en": "From any page back to where you were, signed in", "zh": "从任意页面登录并回到原处"},
        "steps": [
          {"screen": "s-home", "action": {"en": "Click Sign in", "zh": "点击登录"}},
          {"screen": "s-signin", "action": {"en": "Enter email and password", "zh": "输入邮箱和密码"}}
        ]
      }
    ]
  }
}
```

| Key | Meaning |
|---|---|
| `origin` | The address the map was built from. |
| `screens` | The top-level screens. Each one may hold `children`. |
| `workflows` | The journeys. Leave it out, or empty, when the product has none. The map then shows only screens. |
| `id` | Stable across rounds. Start a screen's with `s-` and a workflow's with `w-`, because `patch` finds the first node with an id and task ids share the file. |
| `kind` | `page`, `modal`, `popup` (a menu, popover, dropdown or toast) or `panel` (a drawer or slide-in panel). |
| `title` | The name, in both languages. |
| `path` | The page's address, relative to `origin`. An overlay takes the path of the page that opens it, or none. |
| `open` | For an overlay, the steps that open it, in plain text. The screen's agent follows them. |
| `note` | Optional. One sentence the owner sees when they open the screen in the map, in both languages. |
| `count` | Optional. How many pages share this layout. |
| `children` | Pages reached from this one, and what opens on it. |
| `shot` | The screen's preview, as a `data:` URL. |
| `goal` | A workflow's outcome, as one line, in both languages. |
| `steps` | A workflow's steps, in order. Each names a screen `id` and the `action` taken there. |
| `off` | Optional. `true` starts a screen's or a workflow's switch off. Use it only in a later round. |

## Step B: The owner picks

The map is a stepped form: **Pages**, then **Workflows**. With one of them covered, it has a single step.

- **Pages** shows a tree. Every page has a switch, and every switch starts on. Clicking anywhere on a row switches it; the arrow opens what sits under it. Switching a page off switches off everything under it. **Include all**, above the list, turns them back on.
- **Workflows** shows one card per journey, its steps from left to right. The owner removes a card with its bin, steers one with a note, or adds a journey in their own words.
- Resting the pointer on a row or on a workflow step shows that screen in the preview.

Each steer, and each journey added, is sent as soon as the owner makes it, the way a steer is in the report. It saves `workflowEdits`, and the watcher reports `SENT`. **Review** waits until you have redrawn them:

```json
{"workflowEdits": {"steer": {"w-browser": "Start from the Software products page"}, "add": ["Contact the team"]}}
```

Redraw the workflows before the review:

1. For each steer, change that workflow's steps and goal as the note asks. Keep its id.
2. For each journey added, write a new workflow, with an id starting `w-`, and its steps from the map.
3. Write `sitemap.workflows`, then delete `workflowEdits`. Keep every other key. The page shows the redrawn cards and **Review** works again. Steers that arrive while you redraw are added to `workflowEdits`, so read it again before you delete it.

**Review** saves `exclude`, and the watcher reports `SENT`:

```json
{"exclude": ["s-blog", "s-blog-post", "w-read"]}
```

`exclude` holds the ids of every page switched off, every workflow removed, and everything the owner did not cover. It is an empty list when everything stays in. Review everything else.

## Step C: Review each screen and workflow

1. Set `status` to `queued` on every screen and workflow that `exclude` does not name. Use `patch` with `--set status=queued`.
2. Start one Host `subagent` for each screen and workflow, using the model and effort corresponding to `effort`, as described in *Run the work in parallel* in Polish. Queue the main workflows first, followed by their key screens and then the remaining items in map order. Run no more than `agents` concurrently, defaulting to `6` when unspecified. Start the next queued item as soon as an active item finishes. Give each agent its own headless browser, initialised from the saved session when available.
3. Set `status` to `running` when an agent starts. For a workflow, set `at` to the index of the step it is on, from 0, as it reports moving on. The map puts the beam on that step.
4. When an agent returns, set `status` to `done` and `found` to the number of findings, or `status` to `failed`. For a workflow that broke, leave `at` on the step where it broke. Then add its findings to the report straight away, as in Step D. Do not wait for the other agents.
5. Before you accept an agent's result, check its coverage. If it prints `GAPS`, send the agent back to close them, or close them yourself.

   ```bash
   node "<Polish skill dir>/assets/coverage.mjs" --json "$R.json" --item "<the agent's folder>"
   ```

   Add `--workflow` for a workflow's folder.
6. If the Host has no `subagent`, perform the same work yourself, processing one item at a time in the same queue order.

Give each screen's agent this brief, filled in:

```text
Review one screen of <origin> for Visual Stack Polish. Do not write the answers file
and do not change product code. Do not submit forms: submissions are handled by workflows. Follow
"What you may press" in lenses.md. Production: <true or false>.

Screen: <title> (<kind>), id <id>
Reach it: open <origin><path>, then <open>
Level: <level>. Mode: <mode>.
Checks: <path to skills/polish/lenses.md>, the sections for this level and mode.
Design guide: <path to $R-work/guide.md>. Read it first, as instructed in "The design guide" in lenses.md.
Pictures: <path to skills/polish/report.md>, the section "Pictures".

Cover the screen as in "Covering the page" in lenses.md. Review only this screen:
for a page, leave out the overlays it opens; for an overlay, leave out the page behind it.
For a web-app screen, inspect the desktop layout first, then capture the required phone screenshot while checking for clipping and ensuring controls remain reachable. For website screens, follow the website viewport pass.

Save into <$R>.screens/<id>/:
- survey.md, and coverage.json with this one screen, as "Recording coverage" in lenses.md describes
- every screenshot a finding uses, with its screen size in the file name
- findings.json: an array of findings, each with check, title {en, zh},
  why {en, zh}, today, proposed, rect, loc and spec, as report.md describes
Return the number of findings, and anything you could not open or measure.
```

Give each workflow's agent this brief, filled in:

```text
Walk one workflow of <origin> for Visual Stack Polish, as a first-time visitor would,
and find what makes people give up. Do not write the answers file and do not change
product code. Follow "What you may press" in <path to skills/polish/lenses.md>.
Production: <true or false>. Outside production, complete the journey: submit each form
and create whatever the journey is intended to create. On production or a site we do not own, stop
before the submission step and assess everything visible up to that point.

Workflow: <title>, id <id>. Outcome: <goal>
Steps: <each step: the screen, its address, and the action>
Viewport coverage: <the mode of each step and any device focus requested by the owner>
Checks: the workflow checks WF1 to WF7 in <path to this file>.
Design guide: <path to $R-work/guide.md>. Read it first, as instructed in "The design guide" in lenses.md.
Pictures: <path to skills/polish/report.md>, the section "Pictures".

Follow *Choose the viewport coverage* in `lenses.md`. For a web app, walk through the workflow on desktop first, then sample the main entry point and essential controls on a phone. For a website, walk through the workflow at both primary viewport sizes. At each step, record a verdict for every applicable workflow check and capture the required baseline screenshots. Report each step as you reach it.

Save into <$R>.workflows/<id>/:
- walk.md: each step, what you did and what you saw
- coverage.json, as "Recording coverage" in lenses.md describes, with each step as a screen and
  a verdict on WF1 to WF7 for every step
- every screenshot a finding uses, with its screen size in the file name
- findings.json: an array of findings, each with check, step (its index), title {en, zh},
  why {en, zh}, today, proposed, rect, loc and spec, as report.md describes. The why
  names the step, why people may give up there, and the smallest fix.
Return the number of findings, the step where the workflow broke if it did, and
anything you could not reach.
```

### Workflow checks

Give every check a verdict at every step. A failure is a finding only if it could make someone give up.

- **WF1 · Next step clear.** The control that moves the journey on is easy to find at every step. On a phone it shows without scrolling past unrelated content. It is the most prominent action, and its label says where it goes.
- **WF2 · No dead ends.** Every step has a way forward and a way back. No step leaves the journey: a sign-in wall without a return, a broken link, a link that opens elsewhere with no way back, or an empty result with no next step.
- **WF3 · Errors you can fix.** Invalid or missing input triggers a message beside the relevant field explaining how to correct it. All entered input is preserved. On production or a site we do not own, check the validation feedback available before submission, including messages displayed when fields lose focus and the browser's built-in validation.
- **WF4 · Pick up where you left off.** Back, refresh and reopening the link keep the visitor's place and what they typed. If something will be lost, the page says so first.
- **WF5 · No surprises.** Costs, fees, a required account and any other requirement show before the visitor puts in effort, not at the last step.
- **WF6 · Effort fits the goal.** The number of steps and fields fits what the visitor gets. Nothing is asked twice, and nothing is asked that the outcome does not need.
- **WF7 · The outcome is clear.** The final step confirms success in plain language and explains what happens next. On production or a site we do not own, assess the last step reachable without submitting.

## Step D: Build the report as results arrive

The owner starts answering as soon as the first findings are in. Each agent that returns later adds to the open report.

### Open the report with the first findings

1. Keep the map on screen while agents return with no findings.
2. When the first agent returns with findings, write the report from its findings, as in *Write a finding into the report* below. Copy `../../skills/polish/assets/report-template.html` to `$R.html` first, and fill the header and context as Polish's Step 4 says.
3. In the answers file, set `reviewing` to every screen and workflow still `queued` or `running`, each as `{"id", "title"}` with the title from the map. Set `added` to an empty list and `stage` to `report`. In depth sets `stage` by hand, because each item passed its own coverage check. Keep every other key. Write the HTML first: the open tab moves from the map to the report when `stage` changes.
4. Reply in chat in two sentences: which item came back first, and how many are still out.

If every agent returns with no findings, write the report with no sections and an empty `reviewing`.

### Add each later result

1. Write the agent's findings into `$R.html`, as in *Write a finding into the report*.
2. In the answers file, remove the item from `reviewing`, and add the id of each new section to `added`. Keep every other key. Write the HTML first.
3. For an agent that returns with no findings, or fails, only remove it from `reviewing`.

The page announces the new findings and adds them when the owner presses Show. It lists what is still in `reviewing`, and Approve & finish waits until the list is empty.

A send writes back every key in the answers file. After each `SENT`, read `reviewing` and `added` again, and write them again if the send put back an older copy.

### Write a finding into the report

1. Merge the same kind of defect found on several screens into one section, as Polish asks for one finding per kind of defect. Show it as a consistency finding: crops from up to three screens side by side as Today, the same crops fixed as Proposed. List every screen it affects in the section's spec.
2. When a later screen has a defect that an existing section already covers:
   - If the section has no answer, add the screen to it in place, keeping its id: a crop if the section has fewer than three, and a line in its spec.
   - If the owner approved it, add the screen to its spec only. The approval covers the same fix on the new screen.
   - If the owner rejected it, add nothing, and name the screen in chat.
3. Give each workflow with findings its own category, named after the workflow, such as "Buy a shirt". Rank the first batch of findings by task impact, as described in *Categories* and *Pages and workflows* in `report.md`. Write `#groups` and each section's `data-page` using the workflow's ID, such as `w-buy`, or the page's screen ID.
4. Show a workflow finding with the steps that lead to the break as Today, as a strip of up to four step pictures with a box on the step that breaks. Show the fixed step as Proposed.
5. Put a new screen section at the end of its category, and a new screen category after the last one. Order the first batch as *Categories* in `report.md` says. Later sections stay where they are added, so the owner does not lose their place.
6. Follow *When several fixes share a screen* in `report.md` when findings overlap visually. Write each section according to items 2 and 3 of Polish's Step 4, including Proofread when enabled.

### When the last agent returns

Reply in chat with each screen's and each workflow's count, the step where each workflow broke, each item that failed and why, and what the map left out. Then answer watcher events as Polish's Step 4 says.

## Later rounds

- Reuse the last round's `sitemap`, with its ids, and copy `site-map.html` over the new round's page.
- Rebuild the map only when the owner asks, or when the product has new pages. Keep the ids of screens and workflows that are still there.
- Start the map with the switches the owner left off last round: give each of those screens and workflows `off: true`.

## Notes

- **Why two modes.** Each screen can pass on its own while the journey across them still fails: a sign-in wall in the middle of checkout, or a form that forgets what was typed. Screens finds what is wrong on a page. Workflows finds where people give up.
- **Why group pages by layout.** A product with 400 product pages has one product page layout. Reviewing one, at its longest, finds what reviewing all would, and keeps the map short enough to read.
- **Why each item gets its own agent.** One pass over a large product spends its attention on the first screens it opens. An agent per item gives every screen a full survey and every journey a full walk.
- **Why the report opens early.** A large product can take many minutes to review in full. The owner can answer the first findings while the rest are still being found, so the first batch is built while they decide.
- **Why the survey clicks nothing.** A click can submit, pay or delete. `survey.js` only reads, and the agent decides what is safe to open.
- **Why the survey skips some links.** Even a plain link can trigger a sign-out or deletion, such as `/logout` or `/users/12/delete`. Following such a link could end the owner's session or remove a record partway through mapping.
