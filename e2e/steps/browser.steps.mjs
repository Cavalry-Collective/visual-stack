import { Given, Then, When } from '@cucumber/cucumber'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as agent from '../support/mock-agent.mjs'
import { PAGES } from '../support/world.mjs'

const START_PAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)),
  '../../plugins/vstack/skills/polish/assets/review-start.html')
const BRIDGE_CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../plugins/vstack/lib/json-bridge.mjs')
const REPORT_TEMPLATE = path.resolve(path.dirname(fileURLToPath(import.meta.url)),
  '../../plugins/vstack/skills/polish/assets/report-template.html')

const HOST_NAMES = { claude: 'Claude', codex: 'Codex' }

/** Poll an assertion until it holds — the library-mode stand-in for test-runner expect. */
async function eventually (check, what, timeout = 5000) {
  const start = Date.now()
  let lastError
  while (Date.now() - start < timeout) {
    try { return await check() } catch (error) { lastError = error }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`${what}\n${lastError}`)
}

/** Click the canvas over the page's heading. The canvas is CSS-scaled, so the
    click goes through the mouse at the overlay's on-screen box, not through an
    element-relative position that a transform would misplace. */
async function clickCanvas (world) {
  const overlay = world.browserPage.locator('#overlay')
  await overlay.waitFor()
  const box = await overlay.boundingBox()
  await world.browserPage.mouse.click(box.x + box.width / 8, box.y + 30)
}

When('the reviewer opens the workspace', async function () {
  await this.browserPage.goto(this.origin + this.base + '/')
  await this.browserPage.locator('#frame').waitFor()
})

Then('the tab is titled for the review of {string}', async function (name) {
  await eventually(async () => {
    const title = await this.browserPage.title()
    assert.ok(title.includes(`${name} — Review`), `tab says "${title}"`)
  }, `the tab is titled for ${name}`)
})

Then('the framed page shows the heading {string}', async function (heading) {
  const framed = this.browserPage.frameLocator('#frame').locator('#title')
  await framed.waitFor()
  assert.equal((await framed.textContent()).trim(), heading)
})

Then('the send button is labelled for the host', async function () {
  const label = await this.browserPage.locator('#btnSend').textContent()
  assert.ok(label.includes(HOST_NAMES[this.hostId]),
    `"${label}" names the ${this.hostId} profile`)
})

When('the reviewer clicks the page and writes {string}', async function (note) {
  await clickCanvas(this)
  const editor = this.browserPage.locator('#composer textarea.cnote')
  await editor.waitFor()
  await editor.fill(note)
  await editor.press('Enter')
  await eventually(() => { this.byNote(note) }, 'the comment reaches the server')
})

When('the reviewer clicks the page and dismisses the empty note', async function () {
  await clickCanvas(this)
  await this.browserPage.locator('#composer textarea.cnote').waitFor()
  await this.browserPage.keyboard.press('Escape')
})

Then('a pin marks the comment on the canvas', async function () {
  await this.browserPage.locator('#overlay .mark').first().waitFor()
})

Then('the canvas shows no pins', async function () {
  await eventually(async () => {
    const marks = this.browserPage.locator('#overlay .mark')
    for (let i = 0; i < await marks.count(); i++) {
      assert.equal(await marks.nth(i).isVisible(), false, 'a mark is still visible')
    }
  }, 'every pin is off the canvas')
})

Then('the comment {string} is a draft on the review', async function (note) {
  // The save is a request in flight, so give it the moment it needs to land.
  await eventually(() => {
    assert.equal(this.byNote(note).sentAt, null, 'still being written, not sent')
  }, `"${note}" is on the review as a draft`)
})

Then('the review has no comments on disk', function () {
  const withWords = this.stored().filter(comment => String(comment.note || '').trim())
  assert.deepEqual(withWords, [])
})

When('the reviewer switches to View', async function () {
  await this.browserPage.locator('#modeSwitch button', { hasText: 'View' }).click()
})

When('the reviewer presses Send', async function () {
  const note = [...this.ids.keys()].at(-1)
  await this.browserPage.locator('#btnSend').click()
  await eventually(() => {
    assert.ok(this.byNote(note).sentAt, 'sending stamps the comment')
  }, 'the send reaches the server')
})

/* ── the banner that announces a finished round ── */

Then('the banner says the round is done and shows {string}', async function (summary) {
  const banner = this.browserPage.locator('#workBanner.on')
  await banner.waitFor()
  const headline = await banner.locator('#workText').textContent()
  assert.doesNotMatch(headline, /v\d|Round \d/, `the headline still names a version: "${headline}"`)
  await eventually(async () => {
    assert.equal(await banner.locator('#workSummary').isVisible(), true, 'the summary is shown')
    assert.equal((await banner.locator('#workSummaryText').textContent()).trim(), summary)
  }, 'the summary reaches the banner')
})

When('the reviewer presses the summary chevron', async function () {
  await this.browserPage.locator('#btnSummary').click()
})

Then('the summary is folded away behind the chevron', async function () {
  await eventually(async () => {
    assert.equal(await this.browserPage.locator('#workSummary').isVisible(), false, 'still shown')
    const chevron = this.browserPage.locator('#btnSummary')
    assert.equal(await chevron.isVisible(), true, 'no way back to it')
    assert.equal(await chevron.getAttribute('aria-expanded'), 'false')
  }, 'the summary folds away')
})

Then('the banner carries {string} with it folded away', async function (summary) {
  await eventually(async () => {
    assert.equal((await this.browserPage.locator('#workSummaryText').textContent()).trim(), summary)
    assert.equal(await this.browserPage.locator('#workSummary').isVisible(), false, 'it opened itself')
    assert.equal(await this.browserPage.locator('#btnSummary').isVisible(), true, 'no chevron to open it')
  }, 'the next round arrives folded the way it was left')
})

Then('the summary is open', async function () {
  await eventually(async () => {
    assert.equal(await this.browserPage.locator('#workSummary').isVisible(), true, 'still folded')
    assert.equal(await this.browserPage.locator('#btnSummary').getAttribute('aria-expanded'), 'true')
  }, 'the summary is open')
})

/* ── a question with answers to pick from ── */

When('the agent asks {string} on {string} offering {string} and {string}, recommending {int}',
  function (text, note, first, second, recommend) {
    agent.askWithOptions(this, note, text, [first, second], recommend)
  })

Then('the comment offers {string} and {string}, with {string} recommended',
  async function (first, second, recommended) {
    const choices = this.browserPage.locator('.item .choice')
    await eventually(async () => {
      assert.equal(await choices.count(), 2, 'both options are offered')
    }, 'the options reach the comment')
    assert.deepEqual(
      (await this.browserPage.locator('.item .choice > span').allInnerTexts())
        .map(t => t.trim()),
      [first, second])
    const marked = this.browserPage.locator('.item .choice.rec')
    assert.equal(await marked.count(), 1, 'exactly one is recommended')
    assert.match(await marked.innerText(), new RegExp(recommended))
    assert.match(await marked.innerText(), /Recommended/i)
  })

When('the reviewer picks {string}', async function (option) {
  await this.browserPage.locator('.item .choice', { hasText: option }).click()
})

Then('the thread ends with {string} from the reviewer', async function (text) {
  await eventually(async () => {
    const { comments } = await this.project()
    const last = comments.flatMap(c => c.replies || []).at(-1)
    assert.equal(last?.text, text)
    assert.equal(last?.by, 'reviewer')
  }, 'the pick is posted as the answer')
})

Then('the thread shows {string} and {string} around {int} earlier replies',
  async function (first, last, hidden) {
    const page = this.browserPage
    await eventually(async () => {
      assert.deepEqual(
        (await page.locator('.item .tmsg .body').allInnerTexts()).map(t => t.trim()),
        [first, last])
    }, 'the thread folds down to its first and last message')
    assert.match(await page.locator('.item .tfold').innerText(), new RegExp(`${hidden} earlier replies`))
  })

When('the reviewer presses the fold row {string}', async function (label) {
  await this.browserPage.locator('.item .tfold', { hasText: label }).click()
})

Then('the thread shows all {int} messages', async function (count) {
  await eventually(async () => {
    assert.equal(await this.browserPage.locator('.item .tmsg').count(), count)
  }, 'the thread unfolds')
})

/* ── the comments panel: what it is worth typing in, and how wide it is ── */

When('the reviewer adds a general comment {string}', async function (note) {
  await this.browserPage.locator('#btnGeneral').click()
  const editor = this.browserPage.locator('.item .gnote')
  await editor.waitFor()
  await editor.fill(note)
  await editor.press('Enter')
  await eventually(() => { this.byNote(note) }, 'the comment reaches the server')
})

When('the reviewer starts a general comment {string}', async function (note) {
  await this.browserPage.locator('#btnGeneral').click()
  const editor = this.browserPage.locator('.item .gnote')
  await editor.waitFor()
  await editor.fill(note)
})

When('the reviewer saves it with Enter', async function () {
  await this.browserPage.locator('.item .gnote').press('Enter')
})

Then('the general comment editor is closed', async function () {
  await eventually(async () => {
    assert.equal(await this.browserPage.locator('.item .gnote').count(), 0, 'the box is still open')
  }, 'Enter closes the box it was pressed in')
})

Then('the general comment editor offers Save and the newline hint', async function () {
  const card = this.browserPage.locator('.item', { has: this.browserPage.locator('.gnote') })
  assert.ok(await card.locator('.gsave').isVisible(), 'the Save button is there')
  const hint = await card.locator('.gfoot .hint').textContent()
  assert.match(hint, /Shift\+Enter/, `the hint reads "${hint}"`)
})

const panelWidth = world =>
  world.browserPage.locator('#panel').evaluate(el => el.getBoundingClientRect().width)

When('the reviewer drags the panel edge {int}px wider', async function (by) {
  this.panelWas = await panelWidth(this)
  const grip = await this.browserPage.locator('#panelGrip').boundingBox()
  const y = grip.y + grip.height / 2
  await this.browserPage.mouse.move(grip.x + grip.width / 2, y)
  await this.browserPage.mouse.down()
  await this.browserPage.mouse.move(grip.x + grip.width / 2 - by, y, { steps: 8 })
  await this.browserPage.mouse.up()
})

Then('the comments panel is {int}px wider', async function (by) {
  await eventually(async () => {
    const now = await panelWidth(this)
    assert.ok(Math.abs(now - this.panelWas - by) <= 2,
      `it went from ${Math.round(this.panelWas)} to ${Math.round(now)}`)
    this.panelExpect = now
  }, 'the panel follows the drag')
})

Then('the comments panel keeps its width', async function () {
  await eventually(async () => {
    const now = await panelWidth(this)
    assert.ok(Math.abs(now - this.panelExpect) <= 2,
      `it came back at ${Math.round(now)}, not ${Math.round(this.panelExpect)}`)
  }, 'the width survives a reload')
})

/* ── long pages: the canvas scroll, the page's own scroll, and overlays ── */

Given('a long page is under review', async function () {
  await this.startFileReview(this.hostId, PAGES.tall)
})

Given('a page that keeps its own scrollbar is under review', async function () {
  await this.startFileReview(this.hostId, PAGES.selfScroll)
})

/** The window inside the frame. It scrolls on its own whenever fitting the
    frame to the page would only make the page taller. */
async function framedWindow (world) {
  const handle = await world.browserPage.locator('#frame').elementHandle()
  return handle.contentFrame()
}

/** Where an element of the page under review is on screen. The canvas is
    CSS-scaled, so aiming the mouse at anything means measuring it first. */
async function framedBox (world, selector) {
  const target = world.browserPage.frameLocator('#frame').locator(selector)
  await target.waitFor()
  const box = await target.boundingBox()
  assert.ok(box, `${selector} is on screen`)
  return box
}

/* Both scrolls are re-applied on every attempt rather than done once and then
   waited on. Until the page under review has laid out there is nothing to
   scroll, and a scroll made at that moment is dropped rather than queued — so
   an attempt that observes without repeating the scroll can never recover.

   Each one waits to be at the bottom and to have stayed there, not merely to
   have moved. The bottom keeps moving while the page lays out, and a step that
   stops at the first sign of movement leaves what it scrolled to off screen,
   where the click that follows cannot reach it. */

/** The workspace sizes the frame to the page once that page has loaded, so the
    canvas has no final extent before then. Waiting for the size it set is what
    tells a step the layout it is about to scroll or measure has arrived. */
async function framedPageIsFitted (world) {
  await eventually(async () => {
    const height = await world.browserPage.locator('#frame').evaluate(frame =>
      frame.contentDocument?.readyState === 'complete' ? parseFloat(frame.style.height) || 0 : 0)
    assert.ok(height > 0, 'the workspace has not sized the frame to the page')
  }, 'the workspace sizes the frame to the page')
}

/** Scroll to the bottom and confirm it got there. `reach` scrolls and reports
    where it landed and where the bottom is, in the same evaluation. */
async function scrolledToTheBottom (reach, what) {
  await eventually(async () => {
    const { at, end } = await reach()
    assert.ok(end > 0, `${what} did not scroll`)
    assert.ok(Math.abs(at - end) <= 1, `${what} is not at the bottom`)
  }, `${what} scrolls to the bottom`)
}

When('the reviewer scrolls the framed page to the bottom', async function () {
  await framedPageIsFitted(this)
  const framed = await framedWindow(this)
  await scrolledToTheBottom(() => framed.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight)
    return { at: window.scrollY, end: document.documentElement.scrollHeight - window.innerHeight }
  }), 'the page under review')
})

When('the reviewer scrolls the canvas to the bottom', async function () {
  await framedPageIsFitted(this)
  const port = this.browserPage.locator('#viewportBox')
  await scrolledToTheBottom(() => port.evaluate(element => {
    element.scrollTop = element.scrollHeight
    return { at: element.scrollTop, end: element.scrollHeight - element.clientHeight }
  }), 'the canvas')
})

When('the reviewer clicks {string} in the framed page and writes {string}',
  async function (selector, note) {
    const box = await framedBox(this, selector)
    await this.browserPage.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    const editor = this.browserPage.locator('#composer textarea.cnote')
    await editor.waitFor()
    await editor.fill(note)
    await editor.press('Enter')
    await eventually(() => { this.byNote(note) }, 'the comment reaches the server')
  })

Then('the comment {string} is anchored to {string}', function (note, id) {
  const comment = this.byNote(note)
  assert.ok(comment.anchor, `"${note}" attached to an element`)
  assert.equal(comment.anchor.id, id,
    `it attached to <${comment.anchor.tag}${comment.anchor.id ? ' id=' + comment.anchor.id : ''}>`)
})

When('the framed page opens its confirmation dialog', async function () {
  await this.browserPage.frameLocator('#frame').locator('#open-confirm').click()
  await eventually(async () => {
    assert.ok(await this.browserPage.frameLocator('#frame').locator('#confirm').isVisible(),
      'the dialog never opened')
  }, 'the dialog opens')
})

When('the framed page closes its confirmation dialog', async function () {
  await this.browserPage.frameLocator('#frame').locator('#confirm-cancel').click()
})

Then('the dialog is where the reviewer is looking', async function () {
  await eventually(async () => {
    const dialog = await framedBox(this, '#confirm')
    const port = await this.browserPage.locator('#viewportBox').boundingBox()
    const bottom = port.y + port.height
    assert.ok(dialog.y >= port.y - 2 && dialog.y + dialog.height <= bottom + 2,
      `the dialog runs ${Math.round(dialog.y)}–${Math.round(dialog.y + dialog.height)} ` +
      `and the canvas shows ${Math.round(port.y)}–${Math.round(bottom)}`)
  }, 'the dialog is on screen')
})

Then('the canvas fits the whole page again', async function () {
  await eventually(async () => {
    const framed = await framedWindow(this)
    const pageHeight = await framed.evaluate(() => document.documentElement.scrollHeight)
    const frameHeight = await this.browserPage.locator('#frame').evaluate(el => el.offsetHeight)
    assert.ok(Math.abs(frameHeight - pageHeight) <= 4,
      `the frame is ${frameHeight}px for a ${pageHeight}px page`)
  }, 'the frame goes back to the height of the page')
})

When('the framed page grows', async function () {
  this.canvasScrollWas = await this.browserPage.locator('#viewportBox').evaluate(element => element.scrollTop)
  const framed = await framedWindow(this)
  await framed.evaluate(() => { document.querySelector('main').style.minHeight = '2800px' })
})

Then('the canvas has not moved', async function () {
  const now = await this.browserPage.locator('#viewportBox').evaluate(element => element.scrollTop)
  assert.ok(Math.abs(now - this.canvasScrollWas) <= 1,
    `the canvas was at ${this.canvasScrollWas} and is now at ${now}`)
})

When('the reviewer opens Clear all', async function () {
  await this.browserPage.locator('#btnClear').click()
  await this.browserPage.locator('#clearDialog[open]').waitFor()
})

When('the reviewer chooses to clear the open ones too', async function () {
  await this.browserPage.locator('#clearOpenToo').check()
})

When('the reviewer confirms clearing', async function () {
  await this.browserPage.locator('#btnConfirmClear').click()
  await this.browserPage.locator('#clearDialog[open]').waitFor({ state: 'detached' })
})

Then('the workspace still shows the comment {string}', async function (note) {
  await eventually(async () => {
    const { comments } = await this.project()
    assert.ok(comments.some(comment => comment.note === note), `"${note}" was taken off`)
  }, `"${note}" stays on the list`)
})

/* Earlier holds what was closed more than a minute ago, folded away. A comment
   the agent closed just now belongs above it, where the reviewer can check it. */
Then('nothing is folded into Earlier', async function () {
  const panel = await this.browserPage.locator('#pbody').innerText()
  assert.doesNotMatch(panel, /Earlier/i, `the panel reads:\n${panel}`)
})

/* The Addressed group starts folded, so its heading is what says the round
   landed — the cards inside it are not in the DOM until it is opened. */
Then('the workspace shows {int} comment(s) as addressed', async function (n) {
  await eventually(async () => {
    const panel = await this.browserPage.locator('#pbody').innerText()
    assert.match(panel, new RegExp(`Addressed \\(${n}\\)`, 'i'), `the panel reads:\n${panel}`)
  }, 'the panel shows the addressed group')
})

When('the reviewer clears all comments from the workspace', async function () {
  await this.browserPage.locator('#btnClear').click()
  const confirm = this.browserPage.locator('#clearDialog #btnConfirmClear')
  await confirm.waitFor()
  await confirm.click()
  await eventually(async () => {
    const { comments } = await this.project()
    assert.equal(comments.length, 0)
  }, 'the list empties')
})

/* ── handing a queued comment out to a subagent ── */

/** The card for one comment. The panel is rebuilt on every change, so it is
    found by the id the review holds rather than by a node kept from earlier. */
const cardFor = (world, note) =>
  world.browserPage.locator(`.item[data-id="${world.idFor(note)}"]`)

Then('the hand-out control on {string} is {word}', async function (note, shown) {
  const control = cardFor(this, note).locator('.idelegate')
  await cardFor(this, note).waitFor()
  await eventually(async () => {
    assert.equal(await control.count(), shown === 'shown' ? 1 : 0,
      `the control is ${shown === 'shown' ? 'missing' : 'there'}`)
  }, `the hand-out control on "${note}" is ${shown}`)
})

When('the reviewer hands {string} out to a subagent', async function (note) {
  await cardFor(this, note).locator('.idelegate').click()
  await eventually(() => {
    assert.ok(this.byNote(note).delegatedAt, 'the server records the hand-out')
  }, 'the hand-out reaches the server')
})

Then('the workspace shows {string} as work in flight', async function (note) {
  await eventually(async () => {
    const classes = await cardFor(this, note).getAttribute('class')
    assert.match(classes, /\bworking\b/, `the card reads "${classes}"`)
  }, `the panel shows "${note}" as work in flight`)
})

/* ── Parallel mode: every comment handed out as it is sent ── */

Then('the Parallel mode setting is {word}', async function (shown) {
  await this.browserPage.locator('#settingsBtn').click()
  const row = this.browserPage.locator('#cogParallelRow')
  await eventually(async () => {
    assert.equal(await row.isVisible(), shown === 'shown', `the setting is ${shown === 'shown' ? 'missing' : 'there'}`)
  }, `the setting is ${shown}`)
})

When('the reviewer turns on Parallel mode', async function () {
  await this.browserPage.locator('#settingsBtn').click()
  const box = this.browserPage.locator('#parallelMode')
  await box.check()
  assert.equal(await box.isChecked(), true)
  await this.browserPage.locator('#settingsBtn').click()
})

Then('the server records {string} as handed out', async function (note) {
  await eventually(() => {
    assert.ok(this.byNote(note).delegatedAt, 'the server records the hand-out')
  }, `"${note}" is handed out`)
})

/* ── a Polish report, answered in its own tab ── */

Given('a Polish review is started on its own', async function () {
  await this.startReportServer(fs.readFileSync(START_PAGE, 'utf8'), { stage: 'choose', decisions: {}, overall: '', revised: {} })
})

When('the reviewer opens the review', async function () {
  await this.browserPage.goto(this.reportUrl)
  await this.browserPage.locator('.panel[data-level="clean"]').waitFor()
})

When('the reviewer switches the review to 中文', async function () {
  await this.browserPage.locator('#settingsBtn').click()
  await this.browserPage.locator('#settingsMenu [data-lang="zh"]').click()
  await this.browserPage.keyboard.press('Escape')
})

Then('the level panels read in 中文', async function () {
  await eventually(async () => {
    assert.match(await this.browserPage.locator('.panel[data-level="showcase"]').textContent(), /惊艳/)
  }, 'the Showcase panel reads 惊艳')
})

When('the reviewer picks the level {string}', async function (level) {
  await this.browserPage.locator(`.panel[data-level="${level}"]`).click()
})

Then('the answers file holds the level {string} in {string}', async function (level, lang) {
  await eventually(() => {
    const doc = this.answers()
    assert.equal(doc.level, level)
    assert.equal(doc.lang, lang)
  }, `the answers file holds ${level} in ${lang}`)
})

When('the agent lists {int} tasks and ticks the first', async function (count) {
  const doc = this.answers()
  doc.stage = 'audit'
  doc.tasks = Array.from({ length: count }, (_, index) => ({ id: `task-${index + 1}`, text: { en: `Task ${index + 1}`, zh: `任务 ${index + 1}` }, done: false }))
  fs.writeFileSync(this.answersFile, JSON.stringify(doc, null, 2))
  const tick = spawnSync(process.execPath, [BRIDGE_CLI, 'patch', '--json', this.answersFile, '--id', 'task-1', '--set', 'done=true'])
  assert.equal(tick.status, 0, String(tick.stderr))
})

Then('the review shows {int} of {int} tasks done', async function (done, total) {
  await eventually(async () => {
    assert.equal(await this.browserPage.locator('#progress input[type="checkbox"]').count(), total)
    assert.equal(await this.browserPage.locator('#progress input[type="checkbox"]:checked').count(), done)
  }, `${done} of ${total} tasks are ticked`)
})

When('the agent stops with a problem', async function () {
  fs.writeFileSync(this.answersFile, JSON.stringify({ ...this.answers(), problem: '请先登录网站。' }, null, 2))
  await this.browserPage.locator('#problem:not([hidden])').waitFor({ timeout: 5000 })
})

When('the reviewer presses Retry', async function () {
  await this.browserPage.locator('#retry').click()
})

Then('the answers file asks the agent to retry', async function () {
  await eventually(() => {
    const doc = this.answers()
    assert.equal(doc.retry, true)
    assert.equal(doc.problem, '')
  }, 'the answers file holds retry and no problem')
  await this.browserPage.locator('#problem').waitFor({ state: 'hidden', timeout: 5000 })
  const doc = this.answers()
  delete doc.retry
  fs.writeFileSync(this.answersFile, JSON.stringify(doc, null, 2))
})

When('the agent publishes the report', async function () {
  fs.writeFileSync(this.reportPage, fs.readFileSync(REPORT_TEMPLATE, 'utf8'))
  fs.writeFileSync(this.answersFile, JSON.stringify({ ...this.answers(), stage: 'report' }, null, 2))
})

Then('the same tab shows the report in 中文', async function () {
  await this.browserPage.locator('#f-example .decide').waitFor({ timeout: 5000 })
  assert.equal((await this.browserPage.locator('#f-example .decide [data-d="approve"]').textContent()).trim(), '批准')
  assert.equal((await this.browserPage.locator('#f-example h2').innerText()).trim(), '六个词以内的标题')
})

Then('the answers file still holds the level {string}', async function (level) {
  await eventually(() => { assert.equal(this.answers().level, level) }, `the level ${level} survives a send`)
})

/* ── an in-depth review: one stepped run ── */

const SITE_MAP_PAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)),
  '../../plugins/vstack/experimental/polish-indepth/assets/site-map.html')
const PREVIEW = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250"><rect width="400" height="250" fill="#ddd"/></svg>')

async function railOn (page, step) {
  await eventually(async () => {
    assert.equal(await page.locator('#vsRail').isVisible(), true, 'the rail shows')
    assert.equal((await page.locator('#vsRail [aria-current="step"]').innerText()).trim().toLowerCase(), step.toLowerCase())
  }, `the rail is on ${step}`)
}

async function patchAnswers (world, id, sets) {
  for (const set of sets) {
    const patch = spawnSync(process.execPath, [BRIDGE_CLI, 'patch', '--json', world.answersFile, '--id', id, '--set', set])
    assert.equal(patch.status, 0, String(patch.stderr))
  }
}

When('the reviewer turns on In depth and chooses to cover {string}', async function (cover) {
  const page = this.browserPage
  await page.locator('#optToggle').click()
  assert.equal(await page.locator('#coverChoices').isVisible(), false, 'the scope waits for In depth')
  await page.locator('[data-switch="indepth"]').click()
  assert.equal(await page.locator('[data-switch="indepth"]').getAttribute('aria-checked'), 'true')
  assert.equal(await page.locator('[data-cover="both"]').getAttribute('aria-pressed'), 'true', 'Both is the default scope')
  await page.locator(`[data-cover="${cover}"]`).click()
})

Then('the options summary says In depth covers {string}, with the rail on {string}', async function (scope, step) {
  const page = this.browserPage
  assert.ok((await page.locator('#optSummary').innerText()).includes(`In depth: ${scope}`), 'the summary names the scope')
  await railOn(page, step)
})

When('the reviewer chooses to cover {string} and picks the level {string}', async function (cover, level) {
  const page = this.browserPage
  await page.locator(`[data-cover="${cover}"]`).click()
  await page.locator(`.panel[data-level="${level}"]`).click()
})

Then('the answers file covers {string} at the level {string}', async function (cover, level) {
  await eventually(() => {
    const doc = this.answers()
    assert.equal(doc.indepth, cover)
    assert.equal(doc.level, level)
    assert.equal(doc.proofread, false)
  }, 'the answers file holds the cover and the level')
})

When('the agent publishes a site map of a page with a modal, a panel and a sign-in workflow', async function () {
  fs.writeFileSync(this.reportPage, fs.readFileSync(SITE_MAP_PAGE, 'utf8'))
  const sitemap = {
    origin: 'https://shop.example',
    screens: [{
      id: 's-home', kind: 'page', path: '/', title: { en: 'Home', zh: '首页' },
      children: [
        { id: 's-signin', kind: 'modal', title: { en: 'Sign in', zh: '登录' }, open: 'Click Sign in.', shot: PREVIEW },
        { id: 's-cart', kind: 'panel', title: { en: 'Cart', zh: '购物车' }, open: 'Click the cart.' },
      ],
    }],
    workflows: [{
      id: 'w-signin', title: { en: 'Sign in', zh: '登录' }, goal: { en: 'From the home page to signed in', zh: '从首页到登录成功' },
      steps: [{ screen: 's-home', action: { en: 'Click Sign in', zh: '点击登录' } }, { screen: 's-signin', action: { en: 'Enter email and password', zh: '输入邮箱和密码' } }],
    }],
  }
  fs.writeFileSync(this.answersFile, JSON.stringify({ ...this.answers(), stage: 'map', sitemap }, null, 2))
})

Then('the same tab shows step 1, {string}, with all {int} pages switched on and the rail on {string}', async function (title, count, step) {
  const page = this.browserPage
  await page.locator('#tree .node').first().waitFor({ timeout: 5000 })
  assert.equal(await page.locator('#mapTitle').innerText(), title)
  assert.match(await page.locator('#stepsBar [aria-current="step"]').innerText(), /1\s*Pages/)
  assert.equal(await page.locator('#tree .switch[aria-checked="true"]').count(), count)
  assert.equal(await page.locator('#includeAll').isVisible(), false, 'Include all waits until something is off')
  assert.equal(await page.locator('#next').isVisible(), true, 'the pages step leads on to the workflows')
  assert.equal(await page.locator('#start').isVisible(), false, 'Review waits for the last step')
  await railOn(page, step)
})

When('the reviewer rests the pointer on {string}', async function (id) {
  await this.browserPage.locator(`.node[data-id="${id}"] > .row .title`).hover()
})

Then('the preview beside the map shows {string}', async function (id) {
  const dock = this.browserPage.locator('#dock')
  await eventually(async () => {
    assert.equal(await dock.locator('img').getAttribute('src'), PREVIEW)
    assert.equal(await dock.locator('.cap b').innerText(), 'Sign in')
  }, `the preview shows ${id}`)
  await this.browserPage.mouse.move(0, 0)
  assert.equal(await dock.locator('img').getAttribute('src'), PREVIEW, 'the preview stays after the pointer leaves')
})

When('the reviewer closes the page {string} in the map', async function (id) {
  await this.browserPage.locator(`.node[data-id="${id}"] > .row .chev`).click()
})

Then('the map hides what opens on {string}', async function (id) {
  const page = this.browserPage
  await eventually(async () => {
    assert.equal(await page.locator(`.node[data-id="${id}"] .node`).first().isVisible(), false)
  }, `what opens on ${id} is hidden`)
  assert.equal(await page.locator(`.node[data-id="${id}"] > .row .switch`).getAttribute('aria-checked'), 'true', 'the arrow opens and closes, and leaves the page switched on')
  await page.locator(`.node[data-id="${id}"] > .row .chev`).click()
  await page.locator(`.node[data-id="${id}"] .node`).first().waitFor()
})

When('the reviewer switches off {string}', async function (id) {
  const page = this.browserPage
  // The whole row is the switch, not only the knob.
  await page.locator(`.node[data-id="${id}"] > .row .title`).click()
  assert.equal(await page.locator(`.node[data-id="${id}"] > .row .switch`).getAttribute('aria-checked'), 'false')
  assert.equal(await page.locator('#mapHead #includeAll').isVisible(), true, 'Include all appears above the list once something is off')
})

When('the reviewer moves on to the workflows', async function () {
  await this.browserPage.locator('#next').click()
})

Then('step 2, {string}, shows {string} with its {int} steps', async function (title, id, count) {
  const page = this.browserPage
  const flow = page.locator(`.flow[data-id="${id}"]`)
  await flow.waitFor()
  assert.equal(await page.locator('#mapTitle').innerText(), title)
  assert.equal(await page.locator('#tree').isVisible(), false, 'the pages give way to the workflows')
  assert.match(await page.locator('#stepsBar .past').innerText(), /Pages/)
  assert.equal(await page.locator('.title-row #back').isVisible(), true, 'back sits left of the title')
  assert.equal(await flow.locator('.chip').count(), count)
  assert.equal(await flow.locator('.switch').count(), 0, 'a workflow is steered or removed, not switched')
  assert.match(await page.locator('#start').innerText(), /Review 2 pages and 1 workflow/)
})

When('the reviewer steers {string} with {string} and adds {string}', async function (id, note, journey) {
  const page = this.browserPage
  await page.locator(`.flow[data-id="${id}"] [data-steer]`).click()
  await page.locator(`[data-steer-form="${id}"] input`).fill(note)
  await page.locator(`[data-steer-form="${id}"] button`).click()
  await eventually(async () => {
    assert.match(await page.locator(`.flow[data-id="${id}"]`).getAttribute('class'), /revising/)
  }, 'the steered card waits behind a blur')
  await page.locator('#addInput').fill(journey)
  await page.locator('#addFlow button').click()
  await page.locator('.flow.new').waitFor()
})

When('the reviewer presses {string}', async function (label) {
  const button = this.browserPage.locator('#start')
  assert.equal((await button.innerText()).trim(), label)
  await button.click()
})

Then('the answers file asks to steer {string} and add {string}, and Review waits', async function (id, journey) {
  await eventually(() => {
    const edits = this.answers().workflowEdits
    assert.deepEqual(edits, { steer: { [id]: 'Start from the cart' }, add: [journey] })
    assert.equal(this.answers().exclude, undefined, 'the review has not started')
  }, 'each edit is sent as it is made')
  assert.equal(await this.browserPage.locator('#start').isDisabled(), true, 'Review waits for the redraw')
})

When('the agent redraws the workflows with {string} added', async function (id) {
  const doc = this.answers()
  doc.sitemap.workflows[0].goal = { en: 'From the cart to signed in', zh: '从购物车到登录成功' }
  doc.sitemap.workflows.push({ id, title: { en: 'Contact the team', zh: '联系团队' }, goal: { en: 'From the home page to a sent message', zh: '从首页到发出消息' },
    steps: [{ screen: 's-home', action: { en: 'Click Contact', zh: '点击联系' } }] })
  delete doc.workflowEdits
  fs.writeFileSync(this.answersFile, JSON.stringify(doc, null, 2))
})

Then('the map offers {string}', async function (label) {
  await eventually(async () => {
    assert.equal((await this.browserPage.locator('#start').innerText()).trim(), label)
  }, `the map offers ${label}`)
})

When('the reviewer removes the workflow {string}', async function (id) {
  await this.browserPage.locator(`.flow[data-id="${id}"] [data-remove]`).click()
})

Then('the map is back on step 1, at the first page under review', async function () {
  const page = this.browserPage
  await eventually(async () => {
    assert.match(await page.locator('#stepsBar [aria-current="step"]').innerText(), /1\s*Pages/)
    assert.equal(await page.locator('#tree').isVisible(), true)
  }, 'the map goes back to the pages')
  await page.locator('#stepsBar [data-tab="flows"]').click()
})

Then('the answers file excludes {string}', async function (ids) {
  await eventually(() => {
    const doc = this.answers()
    assert.deepEqual(doc.exclude, ids.split(','))
    assert.equal(doc.level, 'clean', 'the level survives the pick')
  }, 'the answers file holds what was left out')
  await this.browserPage.locator('#start').waitFor({ state: 'hidden' })
})

When('the agent marks {string} done with {int} findings', async function (id, found) {
  await patchAnswers(this, id, ['status=done', `found=${found}`])
})

Then('the map shows {int} of {int} done, with the rail on {string}', async function (done, total, step) {
  const page = this.browserPage
  await page.locator('#stepsBar [data-tab="screens"]').click()
  await eventually(async () => {
    assert.equal(await page.locator('#tally').innerText(), `${done} of ${total} done`)
    assert.match(await page.locator('.node[data-id="s-home"] > .row .status').innerText(), /^Done · 3 found$/)
  }, `${done} of ${total} are done`)
  await railOn(page, step)
  await page.locator('#stepsBar [data-tab="flows"]').click()
})

When('the agent walks {string} to step {int}', async function (id, step) {
  await patchAnswers(this, id, ['status=running', `at=${step - 1}`])
})

Then('the workflow {string} shows step {int} of {int} under review', async function (id, step, total) {
  const flow = this.browserPage.locator(`.flow[data-id="${id}"]`)
  await eventually(async () => {
    assert.equal(await flow.locator('.where').innerText(), `Step ${step} of ${total}`)
    assert.equal(await flow.locator('.chip').nth(step - 1).getAttribute('class'), 'chip k-modal at')
  }, `the workflow is on step ${step}`)
})

Then('the map says {string}', async function (title) {
  const finished = this.browserPage.locator('#alldone')
  await finished.waitFor({ timeout: 5000 })
  assert.equal(await finished.locator('b').innerText(), title)
  assert.equal(await this.browserPage.locator('#tally').isVisible(), false, 'the count gives way to the mark')
})

/* In depth, the report opens with the first findings while other agents are still out. */
const FLOW_SECTION = '<article class="finding" id="f-flow" data-decide><div class="fh"><h2>Sign-in loses the cart</h2></div>' +
  '<div class="cmp"><figure class="side"><figcaption><b>Today</b></figcaption><div class="shot"><img alt="Today" src="' + PREVIEW + '"></div></figure>' +
  '<figure class="side prop"><figcaption><b>Proposed</b></figcaption><div class="shot"><img alt="Proposed" src="' + PREVIEW + '"></div></figure></div></article>'

const stillOut = (world, ids) => {
  const doc = world.answers()
  const all = [...doc.sitemap.screens.flatMap(s => [s, ...(s.children || [])]), ...doc.sitemap.workflows]
  return ids.map(id => ({ id, title: all.find(node => node.id === id).title }))
}

When('the agent publishes the first findings while {string} and {string} are still under review', async function (first, second) {
  fs.writeFileSync(this.reportPage, fs.readFileSync(REPORT_TEMPLATE, 'utf8'))
  fs.writeFileSync(this.answersFile, JSON.stringify({ ...this.answers(), stage: 'report', reviewing: stillOut(this, [first, second]), added: [] }, null, 2))
})

When('the agent finds nothing on {string}', async function (id) {
  const doc = this.answers()
  doc.reviewing = doc.reviewing.filter(item => item.id !== id)
  fs.writeFileSync(this.answersFile, JSON.stringify(doc, null, 2))
})

When('the agent adds the finding {string} from {string}', async function (section, id) {
  fs.writeFileSync(this.reportPage, fs.readFileSync(this.reportPage, 'utf8').replace('<section class="closing"', FLOW_SECTION + '\n<section class="closing"'))
  const doc = this.answers()
  doc.reviewing = doc.reviewing.filter(item => item.id !== id)
  doc.added = [...(doc.added || []), section]
  fs.writeFileSync(this.answersFile, JSON.stringify(doc, null, 2))
})

Then('the report lists {int} still under review, and Approve & finish waits for them', async function (count) {
  const page = this.browserPage
  await eventually(async () => {
    assert.equal(await page.locator('#toc li.wait').count(), count)
  }, `${count} listed as still under review`)
  await toClosing(page)
  assert.match(await page.locator('[data-closing-text]').innerText(),
    count === 1 ? /is still reviewing 1 screen or workflow\./ : new RegExp(`is still reviewing ${count} screens and workflows\\.`))
  assert.equal(await page.locator('#closingFinish').isVisible(), false, 'Approve & finish waits')
  assert.equal(await page.locator('#finishBtn').isDisabled(), true, 'the menu\'s Approve & finish waits too')
})

Then('the page announces {int} new finding(s)', async function (count) {
  await this.browserPage.locator('#pushbar.on').waitFor({ timeout: 5000 })
  assert.match(await this.browserPage.locator('[data-push-text]').innerText(), new RegExp(`added ${count} finding`))
})

Then('the report lists nothing still under review', async function () {
  assert.equal(await this.browserPage.locator('#toc li.wait').count(), 0)
})

Then('the same tab shows the report, with the rail on {string}', async function (step) {
  await this.browserPage.locator('#f-example .decide').waitFor({ timeout: 5000 })
  await railOn(this.browserPage, step)
})

Given('a Polish report is served on its own', async function () {
  await this.startReportServer(fs.readFileSync(REPORT_TEMPLATE, 'utf8'))
})

When('the reviewer opens the report', async function () {
  await this.browserPage.goto(this.reportUrl)
  await this.browserPage.locator('#f-example .decide').waitFor()
})

// The report shows one section at a time; a reviewer reaches another through the index.
async function openSection (page, id) {
  if (!(await page.locator(`#${id}`).isVisible())) await page.locator(`#toc a[data-ref="${id}"]`).click()
  await page.locator(`#${id}.current`).waitFor()
}

When('the reviewer approves the section {string}', async function (id) {
  await openSection(this.browserPage, id)
  await this.browserPage.locator(`#${id} .decide [data-d="approve"]`).click()
})

When('the reviewer steers the section {string} without a note', async function (id) {
  await openSection(this.browserPage, id)
  await this.browserPage.locator(`#${id} .steer-link`).click()
})

When('the reviewer adds the note {string} to {string}', async function (note, id) {
  await this.browserPage.locator(`#${id} .steer textarea`).fill(note)
})

Then('the report asks for a note on {string}', async function (id) {
  assert.equal((await this.browserPage.locator(`#${id} .steer label`).innerText()).trim(), 'What should change?')
  await this.browserPage.locator(`#${id}.current [data-steer-state].needed`).waitFor()
  await this.browserPage.locator(`#${id} .steer textarea:focus`).waitFor()
  assert.equal(this.answers().decisions?.[id], undefined, 'nothing was sent')
})

// Below 1100 px the findings list is a drawer from the left, behind a handle on its edge.
When('on a phone the reviewer picks {string} from the findings drawer', async function (id) {
  const page = this.browserPage
  this.wideViewport = page.viewportSize()
  await page.setViewportSize({ width: 375, height: 667 })
  await eventually(async () => { assert.equal(await page.locator('#rail').isVisible(), false, 'the drawer starts closed') }, 'the drawer is tucked away')
  assert.equal(await page.locator('#railBadge').innerText(), '1', 'the handle counts the unanswered finding')
  await page.locator('#railHandle').click()
  await page.locator('#rail.open').waitFor()
  await eventually(async () => { assert.ok(await page.locator('#rail').isVisible(), 'the drawer opens') }, 'the drawer slides in')
  await page.locator(`#rail a[data-ref="${id}"]`).click()
})

Then('the drawer closes on the section {string}', async function (id) {
  const page = this.browserPage
  await page.locator(`#${id}.current`).waitFor()
  assert.equal(await page.locator('#rail.open').count(), 0, 'the drawer closes')
  assert.equal(await page.locator('#railScrim').isVisible(), false, 'the shade goes')
  await page.setViewportSize(this.wideViewport)
  assert.equal(await page.locator('#railHandle').isVisible(), false, 'a wide screen shows the list beside the page')
})

When('the reviewer opens a picture full size and goes back', async function () {
  await this.browserPage.locator('.finding.current .shot.zoom').first().click()
  await this.browserPage.locator('#lightbox[open]').waitFor()
  await this.browserPage.goBack()
})

Then('the picture closes and the report stays open', async function () {
  await this.browserPage.locator('#lightbox:not([open])').waitFor({ state: 'attached' })
  await this.browserPage.locator('.finding.current').waitFor()
})

When('the reviewer opens the ▾ menu and presses Esc', async function () {
  await this.browserPage.locator('#moreBtn').click()
  await this.browserPage.locator('#moreMenu:not([hidden])').waitFor()
  await this.browserPage.keyboard.press('Escape')
})

Then('the ▾ menu is closed', async function () {
  await this.browserPage.locator('#moreMenu').waitFor({ state: 'hidden' })
})

When('the reviewer presses the right arrow key', async function () {
  await this.browserPage.keyboard.press('ArrowRight')
})

When('the reviewer steers the section {string} with {string}', async function (id, note) {
  await openSection(this.browserPage, id)
  await this.browserPage.locator(`#${id} .steer-link`).click()
  await this.browserPage.locator(`#${id} .steer textarea`).fill(note)
})

When('the reviewer shows the variation {string} of {string}', async function (name, id) {
  await openSection(this.browserPage, id)
  // Each Proposed caption carries the tabs; the one on show is the one to press.
  await this.browserPage.locator(`#${id} .side.prop:not([hidden]) .variants button[data-v="${name}"]`).click()
})

// Two buttons answer a section; Steer is a link beside them, and variations are asked for inside Steer.
Then('the bar offers Approve and Reject, with Steer as a link', async function () {
  const order = await this.browserPage.locator('#f-example .decide button').evaluateAll(buttons => buttons.map(button => button.dataset.d))
  assert.deepEqual(order, ['approve', 'reject'])
  assert.equal((await this.browserPage.locator('#f-example .steer-link').innerText()).trim(), 'Steer')
})

Then('Approve on {string} says only Approve', async function (id) {
  assert.equal((await this.browserPage.locator(`#${id} .decide [data-d="approve"]`).innerText()).trim(), 'Approve')
})

When('the reviewer asks for more variations of {string}', async function (id) {
  await openSection(this.browserPage, id)
  await this.browserPage.locator(`#${id} .steer-link`).click()
  await this.browserPage.locator(`#${id}.steer-open .vary-link`).click()
  assert.equal(await this.browserPage.locator(`#${id}.steer-open`).count(), 0, 'asking for variations needs no note')
})

When('the reviewer sends the answers', async function () {
  await this.browserPage.locator('#sendBtn').click()
  await this.browserPage.locator('.vs-toast.on').waitFor()
})

When('the agent revises the section {string}', async function (id) {
  const sent = this.answers()
  fs.writeFileSync(this.reportPage, fs.readFileSync(this.reportPage, 'utf8').replace('<h2>Drag to compare</h2>', '<h2>Drag the bigger handle</h2>'))
  const note = sent.decisions[id].note
  delete sent.decisions[id]
  sent.revised = { ...sent.revised, [id]: note }
  fs.writeFileSync(this.answersFile, JSON.stringify(sent, null, 2))
})

When('the reviewer shows the revision', async function () {
  await this.browserPage.locator('#pushbar.on').waitFor({ timeout: 5000 })
  await this.browserPage.locator('#pushShow').click()
  await this.browserPage.waitForLoadState('load')
})

// The last slide carries the finish itself, beside a Send that shows only while something is unsent.
/** Move to the closing box, the last slide, from wherever the report is. */
async function toClosing (page) {
  while (!(await page.locator('#nextBtn').isDisabled())) await page.locator('#nextBtn').click()
  await page.locator('.closing.current').waitFor()
}

Then('the closing box points at {string} while it is {word}, in place of Approve & finish', async function (id, state) {
  const page = this.browserPage
  await toClosing(page)
  const text = page.locator('[data-closing-text]')
  await eventually(async () => {
    if (state === 'revised') assert.match(await text.innerText(), /is still revising 1 section\./)
    else assert.match(await text.innerText(), /sections? (has|have) no answer yet\./)
    assert.equal(await page.locator('#closingFinish').isVisible(), false, 'Approve & finish waits')
  }, `the closing box waits on ${id}`)
  await page.locator('#closingGo').click()
  await page.locator(`#${id}.current`).waitFor()
})

Then('the findings list groups the sections by page, with {int} of {int} answered', async function (answered, all) {
  const page = this.browserPage
  assert.equal(await page.locator('[data-view="page"]').getAttribute('aria-pressed'), 'true', 'the list starts by page')
  assert.deepEqual(await page.locator('#toc .cat-label').allInnerTexts(), ['HOME', 'PRICING'])
  assert.equal(await page.locator('#railLine').innerText(), `${all - answered} of ${all} unanswered`)
  assert.match(await page.locator('.group-head').innerText(), /Home\s*›\s*Accessibility/i)
})

When('the reviewer reads the findings by category', async function () {
  await this.browserPage.locator('[data-view="category"]').click()
})

Then('the findings list groups the sections by category, and {string} names {string}', async function (id, chip) {
  const page = this.browserPage
  assert.deepEqual(await page.locator('#toc .cat-label').allInnerTexts(), ['ACCESSIBILITY', 'COMPONENTS'])
  assert.equal(await page.locator('.group-head').isVisible(), false, 'the category heading shows instead')
  assert.equal(await page.locator(`#${id} .chip`).textContent(), chip)
})

When('the reviewer approves the rest of {string} with two presses', async function (group) {
  const page = this.browserPage
  await page.locator('#moreBtn').click()
  const button = page.locator('#restGroupBtn')
  assert.equal(await button.locator('.t').innerText(), `Approve the rest of ${group}`)
  await button.click()
  assert.match(await button.locator('.t').innerText(), /Press again to approve 1/)
  await button.click()
  await page.locator('#moreMenu').waitFor({ state: 'hidden' })
})

When('the reviewer rejects {string} with the reason {string}', async function (id, reason) {
  const page = this.browserPage
  await openSection(page, id)
  await page.locator(`#${id} .decide [data-d="reject"]`).click()
  await page.keyboard.press('w')
  await page.locator(`#${id} .reason-drawer textarea:focus`).waitFor()
  assert.equal(await page.locator(`#${id} .reason-drawer textarea`).getAttribute('maxlength'), '200')
  await page.keyboard.type(reason)
})

Then('the closing slide counts {string} as {int} approved and {string} as {int} rejected', async function (first, approved, second, rejected) {
  const page = this.browserPage
  await toClosing(page)
  const rows = await page.locator('#tally li').allInnerTexts()
  assert.ok(rows.some(row => row.includes(first) && row.includes(`${approved} approved`) && row.includes('0 unanswered')), `"${rows.join(' | ')}" counts ${first}`)
  assert.ok(rows.some(row => row.includes(second) && row.includes(`${rejected} rejected`)), `"${rows.join(' | ')}" counts ${second}`)
})

When('the reviewer presses Approve & finish twice on the last slide, building {int} approved', async function (approved) {
  const page = this.browserPage
  await toClosing(page)
  await eventually(async () => { assert.equal(await page.locator('#closingSend').isVisible(), false, 'nothing is left to send') }, 'Send hides once everything is sent')
  assert.match(await page.locator('[data-closing-text]').innerText(), new RegExp(`Builds the ${approved} approved`))
  await page.locator('#closingFinish').click()
  assert.match(await page.locator('#closingFinish').innerText(), /Press again/)
  await page.locator('#closingFinish').click()
})

Then('the answers file approves {string}', async function (id) {
  await eventually(() => {
    assert.equal(this.answers().decisions[id]?.choice, 'approve')
  }, `${id} is approved in the answers file`)
})

Then('the answers file rejects {string} with the reason {string}', async function (id, note) {
  await eventually(() => {
    assert.deepEqual(this.answers().decisions[id], { choice: 'reject', note })
  }, `${id} is rejected with its reason in the answers file`)
})

Then('the answers file steers {string} with {string}', async function (id, note) {
  await eventually(() => {
    assert.deepEqual(this.answers().decisions[id], { choice: 'steer', note })
  }, `${id} is steered in the answers file`)
})

Then('the answers file approves {string} with the variation {string}', async function (id, name) {
  await eventually(() => {
    assert.deepEqual(this.answers().decisions[id], { choice: 'approve', variant: name })
  }, `${id} is approved with ${name} in the answers file`)
})

Then('the page confirms the request for more variations', async function () {
  await this.browserPage.locator('.vs-toast.on', { hasText: 'Asked for more variations' }).waitFor()
})

Then('the answers file asks for more variations of {string}', async function (id) {
  await eventually(() => {
    assert.deepEqual(this.answers().decisions[id], { choice: 'vary' })
  }, `${id} asks for more variations in the answers file`)
})

Then('the steer box on {string} is closed, quoting {string}', async function (id, note) {
  const section = this.browserPage.locator(`#${id}`)
  await eventually(async () => {
    // The box folds to a zero-height row rather than hiding, so read the fold.
    const height = await section.locator('.steer').evaluate(steer => steer.getBoundingClientRect().height)
    assert.equal(height, 0, 'the box is still open')
    const status = await section.locator('.status').textContent()
    assert.ok(status.includes(note), `the status says "${status}"`)
  }, `the steer box on ${id} closes`)
})

Then('the section {string} shows the revision, quoting {string}', async function (id, note) {
  const section = this.browserPage.locator(`#${id}`)
  await eventually(async () => {
    assert.equal((await section.locator('h2').textContent()).trim(), 'Drag the bigger handle')
    const status = await section.locator('.status').textContent()
    assert.ok(status.includes('Revised') && status.includes(note), `the status says "${status}"`)
    assert.equal(await section.locator('[aria-pressed="true"]').count(), 0, 'it waits for a fresh answer')
  }, `${id} shows the revision`)
})

Then('the report shows the section {string}', async function (id) {
  await this.browserPage.locator(`#${id}.current`).waitFor({ timeout: 5000 })
  assert.equal(await this.browserPage.locator('.finding.current').count(), 1, 'one section shows at a time')
})

Then('the pictures of {string} wait behind a blur', async function (id) {
  const section = this.browserPage.locator(`#${id}`)
  await eventually(async () => {
    const filter = await section.locator('.wipe, .cmp').first().evaluate(pictures => getComputedStyle(pictures).filter)
    assert.match(filter, /blur/, `the pictures are drawn with "${filter}"`)
  }, `${id} waits behind a blur`)
})

Then('the page announces the revision of {string}', async function (id) {
  await this.browserPage.locator('#arrival.on').waitFor({ timeout: 5000 })
  await this.browserPage.locator(`#${id}.ready [data-show-revision]`).waitFor()
})

Then('steering {string} again starts with an empty note', async function (id) {
  await openSection(this.browserPage, id)
  await this.browserPage.locator(`#${id} .steer-link`).click()
  assert.equal(await this.browserPage.locator(`#${id} .steer textarea`).inputValue(), '')
})

Then('the page shows the review filed with {int} approved', async function (count) {
  const filed = this.browserPage.locator('.filed')
  await filed.waitFor({ timeout: 5000 })
  assert.match(await filed.locator('.filed-stamp').innerText(), new RegExp(`${count}`))
  assert.equal(await filed.locator('.filed-stack img').count(), count)
})

Given('a Polish report with no sections is served', async function () {
  const template = fs.readFileSync(REPORT_TEMPLATE, 'utf8')
  await this.startReportServer(template.replace(/<!-- Sections sit under a category heading[\s\S]*?(?=<section class="closing")/, ''))
})

When('the reviewer opens the empty report', async function () {
  this.pageErrors = []
  this.browserPage.on('pageerror', error => this.pageErrors.push(String(error)))
  await this.browserPage.goto(this.reportUrl)
})

Then('the report says there is nothing to change', async function () {
  await this.browserPage.locator('.empty-note h2').waitFor()
  assert.equal((await this.browserPage.locator('.empty-note h2').innerText()).trim(), 'Nothing to change at this level')
  await this.browserPage.locator('.closing.current').waitFor()
  assert.deepEqual(this.pageErrors, [], 'the page runs without errors')
})

When('the agent recommends the level {string}', async function (level) {
  const doc = this.answers()
  doc.recommend = { level, reason: { en: 'The screen looks right.', zh: '页面看起来没问题。' } }
  fs.writeFileSync(this.answersFile + '.tmp', JSON.stringify(doc))
  fs.renameSync(this.answersFile + '.tmp', this.answersFile)
})

When('the agent finds no design guide', async function () {
  const doc = this.answers()
  doc.guideDetected = ''
  fs.writeFileSync(this.answersFile + '.tmp', JSON.stringify(doc))
  fs.renameSync(this.answersFile + '.tmp', this.answersFile)
})

Then('the Design guide option reads {string} and offers {string}', async function (status, action) {
  const page = this.browserPage
  await eventually(async () => {
    assert.equal(await page.locator('#guideOpt').getAttribute('hidden'), null, 'the option shows once the agent has looked')
    assert.equal((await page.locator('#guideText').textContent()).replace(/\s+/g, ' ').trim(), status)
  }, `the option reads ${status}`)
  assert.equal(await page.locator('#guideLink').textContent(), action)
  assert.equal(await page.locator('#options').isVisible(), false, 'the options start folded')
})

When('the agent finds the design guide {string}', async function (folder) {
  const doc = this.answers()
  doc.guideDetected = folder
  fs.writeFileSync(this.answersFile + '.tmp', JSON.stringify(doc))
  fs.renameSync(this.answersFile + '.tmp', this.answersFile)
})

When('the reviewer sets the design guide path {string} and picks a level before typing it', async function (guidePath) {
  this.providedGuide = guidePath
  const page = this.browserPage
  await page.locator('#optToggle').click()
  await page.locator('#guideLink').click()
  assert.equal(await page.locator('#guideLink').textContent(), '使用 design/', 'the link goes back to the guide that was found')
  await page.locator('#optToggle').click()
  await page.locator('.panel[data-level="clean"]').click()
})

Then('the review opens the options and asks for the design guide\'s path before the level is picked', async function () {
  const page = this.browserPage
  await page.locator('#guidePath.missing').waitFor({ timeout: 5000 })
  assert.equal(await page.locator('#options').isVisible(), true, 'the options open to show the empty path')
  assert.equal(this.answers().level, undefined, 'no level is saved without the path')
  await page.locator('#guidePath').fill(this.providedGuide)
})

Then('the answers file follows the design guide {string}', async function (guidePath) {
  await eventually(() => { assert.deepEqual(this.answers().guide, { source: 'provided', path: guidePath }) }, 'the answers file holds the guide')
})

Then('the panel {string} shows as recommended', async function (level) {
  await this.browserPage.locator(`.panel[data-level="${level}"].rec .p-rec`).waitFor({ timeout: 5000 })
  assert.equal(await this.browserPage.locator('.panel.rec').count(), 1, 'one panel is recommended')
  assert.match(await this.browserPage.locator('#recLine').innerText(), /页面看起来没问题/)
})

When('the reviewer chooses Report only', async function () {
  if (!await this.browserPage.locator('#options').isVisible()) await this.browserPage.locator('#optToggle').click()
  await this.browserPage.locator('[data-delivery="report"]').click()
})

const hostProfile = hostId => JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), `../../plugins/vstack/host-profiles/${hostId}.json`), 'utf8'))

When('the reviewer sets the effort to {string}, runs {int} agents at once and turns on failure handling and Proofread', async function (effort, agents) {
  const page = this.browserPage
  assert.equal(await page.locator('[data-effort="medium"]').getAttribute('aria-pressed'), 'true', 'Medium is the default')
  if (hostProfile(this.hostId).capabilities.subagents) {
    assert.equal(await page.locator('#agentsRange').inputValue(), '6', 'six agents at once is the default')
    await page.locator('#agentsRange').focus()
    for (let value = 6; value > agents; value--) await page.keyboard.press('ArrowLeft')
    assert.equal(await page.locator('#agentsValue').innerText(), String(agents))
  } else {
    assert.equal(await page.locator('#agentsOpt').isVisible(), false, 'a host without subagents has no agents to set')
  }
  assert.equal(await page.locator('[data-switch][aria-checked="true"]').count(), 0, 'failure checks and experiments start off')
  await page.locator(`[data-effort="${effort}"]`).click()
  await page.locator('[data-switch="failures"]').click()
  await page.locator('[data-switch="proofread"]').click()
})

Then('Done folds the options into one line under the panels, on a phone as well', async function () {
  const page = this.browserPage
  await page.locator('#optToggle').click()
  assert.equal(await page.locator('#options').isVisible(), false, 'Done folds the options')
  const agents = hostProfile(this.hostId).capabilities.subagents ? ' · 4 个智能体' : ''
  assert.equal(await page.locator('#optSummary').innerText(), `只出报告 · 投入程度：高${agents} · 规范：docs/brand.html · 已开故障检查 · 已开实验功能`)
  const size = page.viewportSize()
  await page.setViewportSize({ width: 375, height: 667 })
  const panel = await page.locator('.panel').first().boundingBox()
  assert.ok(panel.y < 300, `the first level starts at ${Math.round(panel.y)}, on the first screen`)
  const panels = await page.locator('#panels').boundingBox(), summary = await page.locator('.opt-summary').boundingBox()
  assert.ok(summary.y > panels.y + panels.height, 'the options line sits under the panels')
  await page.setViewportSize(size)
})

Then('the effort hint names the model for {string}', async function (effort) {
  const profile = hostProfile(this.hostId)
  const hint = await this.browserPage.locator('#effortHint').innerText()
  const run = profile.effortLevels?.[effort]
  if (run) assert.ok(hint.includes(run.modelName), `"${hint}" names ${run.modelName}`)
  else assert.match(hint, /沿用当前模型/, `"${hint}" says the model stays as it is`)
})

Then('the answers file runs at {string} effort with {int} agents at once, with only failure handling and Proofread on', async function (effort, agents) {
  const expectedAgents = hostProfile(this.hostId).capabilities.subagents ? agents : 6
  await eventually(() => {
    const doc = this.answers()
    assert.equal(doc.effort, effort)
    assert.equal(doc.agents, expectedAgents)
    assert.equal(doc.proofread, true)
    assert.equal(doc.trimCopy, false)
    assert.equal(doc.failures, true)
  }, 'the answers file holds the effort, the failure checks and the experiments')
})

Then('the answers file asks for a report', async function () {
  await eventually(() => { assert.equal(this.answers().delivery, 'report') }, 'the answers file holds the delivery')
})

Given('a design report handoff is served', async function () {
  const template = fs.readFileSync(REPORT_TEMPLATE, 'utf8')
  await this.startReportServer(template.replace('<html', '<html data-handoff').replaceAll(' data-decide>', ' data-decide data-decision="approve">'))
})

When('the reviewer opens the handoff report', async function () {
  await this.browserPage.goto(this.reportUrl)
  await this.browserPage.locator('#f-example').waitFor()
})

Then('every section shows at once, with nothing to answer', async function () {
  const sections = this.browserPage.locator('.finding')
  const total = await sections.count()
  assert.ok(total > 1, 'the template has several sections')
  for (let index = 0; index < total; index++) assert.ok(await sections.nth(index).isVisible(), `section ${index + 1} shows`)
  assert.equal(await this.browserPage.locator('.decide:visible').count(), 0, 'no decision buttons')
  assert.equal(await this.browserPage.locator('.slidenav').isVisible(), false, 'no slide controls')
})

// A Host with pull delivery, such as Codex, waits in bounded calls and resumes from the WAIT line.
function runWait (world, command) {
  const result = spawnSync('/bin/sh', ['-c', command], { cwd: world.temp, encoding: 'utf8', timeout: 30000 })
  world.waitOutput = result.stdout
  world.waitCommand = (result.stdout.match(/^WAIT +(.+)$/m) || [])[1]
}

When('the agent waits {int} second for an answer', function (seconds) {
  // Under the tool's former name, which an agent on an older copy of the skill still passes.
  runWait(this, `node "${BRIDGE_CLI}" watch --json "${this.answersFile}" --tool design-review --next --timeout ${seconds} --seq 0`)
})

Then('the wait ends IDLE with a command that resumes from seq 0', function () {
  assert.match(this.waitOutput, /^IDLE +target-round-1 · seq 0$/m)
  assert.match(this.waitCommand, / watch --json .+ --tool polish --next --timeout 1 --seq 0$/, 'the resume command uses the current name')
})

When('the agent runs the wait command it was given', async function () {
  await eventually(() => { assert.equal(this.answers().decisions['f-example']?.choice, 'approve') }, 'the approval is sent')
  runWait(this, this.waitCommand)
})

Then('the wait reports the send, with a command that resumes from it', function () {
  const sent = this.waitOutput.match(/^SENT +target-round-1 · seq (\d+) · read /m)
  assert.ok(sent, `a SENT line in:\n${this.waitOutput}`)
  assert.ok(Number(sent[1]) > 0, 'the seq moved on')
  assert.match(this.waitCommand, new RegExp(` --seq ${sent[1]}$`))
})

// Off disk or in an Artifact there is no bridge; Send copies a brief. The clipboard is captured
// in the page, so the run never touches the machine's real clipboard.
Given('a Polish report is opened off disk', async function () {
  await this.browserPage.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => { window.__copied = text; return Promise.resolve() } } })
  })
  await this.browserPage.goto('file://' + REPORT_TEMPLATE)
  await this.browserPage.locator('#f-example .decide').waitFor()
})

Then('the copied brief carries the context, the reason and the spec of {string}', async function (id) {
  const brief = await this.browserPage.evaluate(() => window.__copied)
  assert.match(brief, /^# Polish decisions: Target/)
  assert.match(brief, /## Context\nTarget: the address, screen or repo path reviewed\./)
  assert.match(brief, /## How to act on this/)
  const section = brief.split('\n### ').find(part => part.includes(`(${id})`))
  assert.ok(section, `${id} is in the brief`)
  assert.match(section, /Decision: Approved/)
  assert.match(section, /Why: The grey hints in the form are too pale to read/)
  assert.match(section, /Today: One short detail\nProposed: One short detail/)
  assert.match(section, /Spec:\nWhere: the sign-up form/)
  assert.doesNotMatch(section, /六个词|一句简短/, 'English only')
})

Then('the copied brief steers {string} with {string} and leaves {string} unanswered', async function (steered, note, open) {
  const brief = await this.browserPage.evaluate(() => window.__copied)
  assert.match(brief, new RegExp(`## Steer \\(1\\)\\n\\n### [^\\n]+\\(${steered}\\)\\nDecision: Steer\\nOwner's note: ${note}`))
  assert.match(brief, new RegExp(`## Unanswered \\(1\\)\\n\\n### [^\\n]+\\(${open}\\)\\nDecision: Unanswered`))
  assert.match(brief, /Proposed \(Lanes\): One short detail\nProposed \(Band\): One short detail/, 'an unanswered section lists every variation')
})

Then('the report server has closed', async function () {
  assert.ok(await this.waitForServerExit(), 'Approve & finish closes the server')
})

/* ── shared as an Artifact: no server, so Copy puts the brief on the clipboard ── */

const BUNDLER = path.resolve(path.dirname(fileURLToPath(import.meta.url)),
  '../../plugins/vstack/skills/review/assets/bundle-artifact.mjs')

When('the review is bundled as an Artifact and opened on a phone', async function () {
  const artifact = path.join(this.temp, 'page-review.html')
  const run = spawnSync(process.execPath, [BUNDLER, '--file', this.page, '--out', artifact, '--host', this.hostId], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  const page = this.browserPage
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => { window.__copied = text; return Promise.resolve() } } })
  })
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('file://' + artifact)
  await page.locator('#frame').waitFor()
})

Then('the Copy button fits on the phone screen', async function () {
  const page = this.browserPage
  const width = page.viewportSize().width
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, 'nothing scrolls sideways')
  for (const control of ['#btnSend', '#btnSendMore']) {
    const box = await page.locator(control).boundingBox()
    assert.ok(box.x + box.width <= width, `${control} ends at ${box.x + box.width}, past ${width}`)
  }
})

When('the reviewer clicks the Artifact page and writes {string}', async function (note) {
  await clickCanvas(this)
  const editor = this.browserPage.locator('#composer textarea.cnote')
  await editor.waitFor()
  await editor.fill(note)
  await editor.press('Enter')
})

When('the reviewer presses Copy', async function () {
  await this.browserPage.locator('#btnSend').click()
  await eventually(async () => {
    assert.ok(await this.browserPage.evaluate(() => window.__copied), 'something was copied')
  }, 'Copy fills the clipboard')
})

Then('the copied brief lists {int} open comment(s), {string}', async function (count, note) {
  const brief = await this.browserPage.evaluate(() => window.__copied)
  assert.match(brief, new RegExp(`^${count} open comment\\(s\\)`, 'm'))
  assert.ok(brief.includes(note), `the brief carries "${note}":\n${brief}`)
})

Then('the workspace says {int} comment(s) was/were copied', async function (count) {
  await eventually(async () => {
    const said = await this.browserPage.locator('.vs-toast').innerText()
    assert.match(said, new RegExp(`Copied ${count} comment`))
    assert.ok(said.includes(HOST_NAMES[this.hostId]), `"${said}" names the host`)
  }, 'the toast counts what was copied')
})
