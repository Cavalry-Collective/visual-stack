import { Given, Then, When } from '@cucumber/cucumber'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import * as agent from '../support/mock-agent.mjs'

const HOST_NAMES = { claude: 'Claude', codex: 'Codex' }
const NAMES = ['Basecamp', 'HoneyBook', 'Linear', 'Notion', 'Miro', 'Are.na']
// One reference per corner, then one more on each side of the vertical axis.
const PLACES = [[18, 22], [40, 30], [78, 25], [22, 78], [60, 72], [88, 88]]

async function eventually (check, what, timeout = 8000) {
  const start = Date.now()
  let lastError
  while (Date.now() - start < timeout) {
    try { return await check() } catch (error) { lastError = error }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`${what}\n${lastError}`)
}

const boardDoc = world => JSON.parse(fs.readFileSync(world.answersFile, 'utf8'))

/** Fixture setup: write owner keys straight into the board document, before the page opens. */
function seed (world, patch) {
  fs.writeFileSync(world.answersFile, JSON.stringify({ ...boardDoc(world), ...patch }, null, 2))
}

function synced (world) {
  const run = agent.sync(world)
  assert.equal(run.status, 0, run.stderr)
}

function references (world, zh = false) {
  return NAMES.map((name, i) => ({
    id: `r${i + 1}`,
    name,
    title: zh ? `模式 ${i + 1}` : `Pattern ${i + 1}`,
    why: zh ? `第 ${i + 1} 个参考的理由。` : `Why reference ${i + 1} matters.`,
    source: `https://example.com/${i + 1}`,
    x: PLACES[i][0],
    y: PLACES[i][1],
    shots: [{ file: agent.screenshotFixture(world, `r${i + 1}-1.png`), caption: 'Screen 1' }],
  }))
}

const QUESTIONS = {
  directions: ['A simpler overview', 'A more guided experience', 'More room to explore'],
  audience: ['Clients checking progress', 'The agency team', 'A finance contact'],
  action: ['Approve a deliverable', 'See what changed', 'Ask a question'],
}

function finishResearch (world) {
  const zh = boardDoc(world).lang === 'zh'
  agent.writeWork(world, {
    progress: ['Explore', 'Compare', 'Capture'].map((text, i) => ({ id: `s${i}`, text, done: true })),
    references: references(world, zh),
    questions: QUESTIONS,
    handled: boardDoc(world).request.n,
    stage: 'rating',
  })
  synced(world)
}

/** Brings the board to the plane as a finished research request would, without the page. */
function seedResearched (world) {
  seed(world, { stage: 'researching', brief: { text: 'A client portal.', attachments: [] }, request: { n: 1, kind: 'research' } })
  finishResearch(world)
}

function seedBuilding (world) {
  seedResearched(world)
  seed(world, {
    stage: 'building',
    votes: { r1: { vote: 'like' }, r2: { vote: 'dislike' } },
    answers: [{ q: 'lead', a: 'Basecamp · Pattern 1', custom: false }, { q: 'audience', a: QUESTIONS.audience[0], custom: false }, { q: 'action', a: QUESTIONS.action[0], custom: false }],
    request: { n: 2, kind: 'build' },
  })
}

function publishRound (world, n) {
  const request = boardDoc(world).request
  const file = `rounds/round-${n}.html`
  fs.mkdirSync(path.join(world.researchDir, 'rounds'), { recursive: true })
  fs.writeFileSync(path.join(world.researchDir, file),
    `<!doctype html><html><head><meta charset="utf-8"><title>Round ${n}</title></head><body><h1 id="round">Round ${n}</h1><script>document.body.dataset.ran = 'yes'</script></body></html>`)
  const rounds = [...agent.researchWork(world).rounds, {
    n, parent: n === 1 ? null : request.round, comment: n === 1 ? '' : request.comment, name: `Direction ${n}`, summary: `What round ${n} changed.`, file,
  }]
  agent.writeWork(world, { rounds, stage: 'mockup', handled: request.n, progress: [] })
  synced(world)
}

async function openBoard (world) {
  await world.browserPage.goto(world.reportUrl)
  await world.browserPage.locator('#app').waitFor()
}

async function waitForTiles (world, count) {
  await eventually(async () => assert.equal(await world.browserPage.locator('.plane .tile').count(), count), `the plane shows ${count} references`, 15000)
}

async function frameText (world) {
  const frame = await world.browserPage.locator('.preview-wrap iframe').elementHandle()
  const inner = await frame.contentFrame()
  return inner.evaluate(() => document.querySelector('#round')?.textContent)
}

/* Setup */

Given('a research board is started for {string}', async function (subject) {
  await this.startResearchBoard(subject)
})

Given('the agent has finished research with {int} references', function (count) {
  assert.equal(count, NAMES.length)
  seedResearched(this)
})

Given('the owner has voted {string}', function (list) {
  const votes = Object.fromEntries(list.split(',').map((vote, i) => [`r${i + 1}`, { vote }]))
  seed(this, { votes })
})

Given('the owner has asked for a mockup', function () {
  seedBuilding(this)
})

Given('the owner has a mockup', function () {
  seedBuilding(this)
  publishRound(this, 1)
})

When('the owner opens the board', async function () {
  await openBoard(this)
})

When('the owner reloads the board', async function () {
  await this.browserPage.reload()
  await this.browserPage.locator('#thought').waitFor()
})

/* Scratchpad */

When('the owner presses Research idea with an empty brief', async function () {
  await this.browserPage.click('#begin')
})

Then('the board refuses the empty brief', async function () {
  await eventually(async () => assert.equal(await this.browserPage.textContent('#brief-error'), 'Write an idea or add a reference image.'), 'the empty brief is refused')
  assert.equal(boardDoc(this).request.n, 0)
  assert.equal(boardDoc(this).stage, 'scratchpad')
})

When('the owner types the idea {string}', async function (idea) {
  this.idea = idea
  await this.browserPage.fill('#thought', idea)
})

When('the owner attaches a reference image', async function () {
  const image = path.join(this.temp, 'sketch.png')
  fs.copyFileSync(path.join(this.researchDir, agent.screenshotFixture(this, 'sketch.png')), image)
  fs.rmSync(path.join(this.researchDir, 'shots'), { recursive: true })
  await this.browserPage.setInputFiles('#files', image)
  await eventually(async () => assert.equal(await this.browserPage.locator('#attachments img').count(), 1), 'the image is attached')
})

Then('the idea and the image are still in the scratchpad', async function () {
  assert.equal(await this.browserPage.inputValue('#thought'), this.idea)
  await eventually(async () => assert.equal(await this.browserPage.locator('#attachments img').count(), 1), 'the image is restored')
})

When('the owner presses Research idea', async function () {
  await this.browserPage.click('#begin')
  await this.browserPage.locator('.scene').waitFor()
})

Then('the board asks the agent to research the brief', async function () {
  await eventually(() => {
    const doc = boardDoc(this)
    assert.deepEqual(doc.request, { n: 1, kind: 'research' })
    assert.equal(doc.stage, 'researching')
    assert.equal(doc.brief.text, this.idea)
    assert.equal(doc.brief.attachments.length, 1)
  }, 'the board sent a research request')
})

Then('sync moves the attached image into the subject folder', function () {
  synced(this)
  const [attachment] = boardDoc(this).brief.attachments
  assert.equal(attachment.dataUrl, undefined)
  assert.match(attachment.file, /^attachments\/[0-9a-f]{8}\.\w+$/)
  assert.ok(fs.existsSync(path.join(this.researchDir, attachment.file)))
})

When('the agent lists {int} progress steps and ticks the first', function (count) {
  agent.writeWork(this, { progress: Array.from({ length: count }, (_, i) => ({ id: `s${i}`, text: `Step ${i + 1}`, done: i === 0 })) })
  synced(this)
})

When('the agent finds {string} and {string}', function (first, second) {
  agent.writeWork(this, { references: references(this).slice(0, 2).map((reference, i) => ({ ...reference, name: [first, second][i], shots: [] })) })
  synced(this)
})

Then('the board shows {int} of {int} steps done and lists {string} and {string}', async function (done, total, first, second) {
  await eventually(async () => {
    assert.equal(await this.browserPage.locator('.work > span').count(), total)
    assert.equal(await this.browserPage.locator('.work > span.done').count(), done)
    const found = await this.browserPage.textContent('.found')
    assert.ok(found.includes(first) && found.includes(second), found)
  }, 'the research progress shows')
})

When('the agent finishes research with {int} references', function (count) {
  assert.equal(count, NAMES.length)
  finishResearch(this)
})

Then('the plane shows {int} references, each in its quadrant, with no two overlapping', async function (count) {
  await waitForTiles(this, count)
  await new Promise(resolve => setTimeout(resolve, 1500))
  const boxes = await this.browserPage.$$eval('.plane .tile', tiles => tiles.map(tile => {
    const box = tile.getBoundingClientRect()
    const field = tile.offsetParent.getBoundingClientRect()
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, midX: field.left + field.width / 2, midY: field.top + field.height / 2 }
  }))
  boxes.forEach((box, i) => {
    const [x, y] = PLACES[i]
    assert.equal((box.left + box.right) / 2 < box.midX, x < 50, `reference ${i + 1} is on the wrong side`)
    assert.equal((box.top + box.bottom) / 2 < box.midY, y < 50, `reference ${i + 1} is in the wrong half`)
  })
  for (let a = 0; a < boxes.length; a++) {
    for (let b = a + 1; b < boxes.length; b++) {
      const apart = boxes[a].right <= boxes[b].left || boxes[b].right <= boxes[a].left || boxes[a].bottom <= boxes[b].top || boxes[b].bottom <= boxes[a].top
      assert.ok(apart, `references ${a + 1} and ${b + 1} overlap`)
    }
  }
  // Each axis name sits at the middle of its own edge of the plane.
  const labels = await this.browserPage.$$eval('.field .axis-label', items => items.map(label => {
    const box = label.getBoundingClientRect()
    const field = label.offsetParent.getBoundingClientRect()
    return { end: [...label.classList].find(name => /^axis-[nswe]$/.test(name)), x: (box.left + box.right) / 2 - field.left, y: (box.top + box.bottom) / 2 - field.top, width: field.width, height: field.height }
  }))
  assert.equal(labels.length, 4, 'the plane names all four axis ends')
  for (const label of labels) {
    const side = { 'axis-n': label.y < label.height * 0.1, 'axis-s': label.y > label.height * 0.9, 'axis-w': label.x < label.width * 0.1, 'axis-e': label.x > label.width * 0.9 }[label.end]
    assert.ok(side, `${label.end} is not on its edge`)
  }
})

Then('each reference shows its screenshot, reason and source', async function () {
  const tiles = await this.browserPage.$$eval('.plane .tile', items => items.map(tile => ({
    image: tile.querySelector('img')?.src.startsWith('data:image/') ?? false,
    text: tile.textContent,
    source: tile.querySelector('a[href^="https://example.com/"]') !== null,
  })))
  tiles.forEach((tile, i) => {
    assert.ok(tile.image, `reference ${i + 1} has no embedded screenshot`)
    assert.ok(tile.text.includes(`Why reference ${i + 1} matters.`), `reference ${i + 1} has no reason`)
    assert.ok(tile.source, `reference ${i + 1} has no source`)
  })
})

When("the board's server stops and the board is served again", async function () {
  this.server.kill('SIGTERM')
  assert.ok(await this.waitForServerExit(), 'the server did not stop')
  await this.serveBridge(this.answersFile, this.reportPage, 'research', this.hostId)
  await openBoard(this)
})

Then('the board reopens on the plane', async function () {
  await waitForTiles(this, NAMES.length)
})

When('the owner presses Start over once', async function () {
  await this.browserPage.click('#restart')
})

Then('nothing is sent yet', async function () {
  assert.equal(await this.browserPage.textContent('#restart'), 'Press again to start over')
  assert.equal(boardDoc(this).request.kind, 'research')
})

When('the owner presses Start over again', async function () {
  this.runBefore = boardDoc(this).run
  await this.browserPage.click('#restart')
})

Then('the board asks the agent to start over and shows an empty scratchpad', async function () {
  await eventually(() => {
    const doc = boardDoc(this)
    assert.equal(doc.request.kind, 'start-over')
    assert.notEqual(doc.run, this.runBefore)
    assert.equal(doc.stage, 'scratchpad')
    assert.deepEqual(doc.votes ?? {}, {})
  }, 'the board sent start-over')
  await this.browserPage.locator('#thought').waitFor()
  assert.equal(await this.browserPage.inputValue('#thought'), '')
})

When('the agent starts the board fresh', function () {
  assert.equal(agent.sync(this).status, 3, 'sync did not report the start over')
  agent.startFresh(this)
})

Then('the subject folder holds only a fresh work.json', function () {
  assert.deepEqual(fs.readdirSync(this.researchDir), ['work.json'])
  const work = agent.researchWork(this)
  assert.equal(work.run, boardDoc(this).run)
  assert.deepEqual(work.references, [])
  assert.equal(work.handled, boardDoc(this).request.n)
})

/* Language */

When('the owner switches the board to 中文', async function () {
  await this.browserPage.click('#settingsBtn')
  await this.browserPage.click('#langSwitch [data-lang="zh"]')
  await this.browserPage.keyboard.press('Escape')
})

Then('the scratchpad reads in 中文', async function () {
  await eventually(async () => {
    assert.equal(await this.browserPage.textContent('#pad h1'), '你在想什么？')
    assert.equal((await this.browserPage.textContent('#begin')).trim(), '研究这个想法 →')
  }, 'the scratchpad is in Chinese')
})

Then('the board document saves the language {string}', async function (lang) {
  await eventually(() => assert.equal(boardDoc(this).lang, lang), `the board saved lang ${lang}`)
})

Then('the plane reads in 中文', async function () {
  await waitForTiles(this, NAMES.length)
  assert.ok((await this.browserPage.textContent('.page-head h2')).includes('为 6 个参考打分'))
  assert.ok((await this.browserPage.textContent('.plane')).includes('第 1 个参考的理由。'))
  assert.equal(boardDoc(this).lang, 'zh')
})

/* Rating */

const dialogTitle = world => world.browserPage.textContent('#detail #product-title')

When('the owner presses Rate next', async function () {
  await openBoard(this)
  await waitForTiles(this, NAMES.length)
  await this.browserPage.click('#rate-next')
})

Then('the dialog shows reference {int}', async function (n) {
  await eventually(async () => assert.equal(await dialogTitle(this), `Pattern ${n}`), `the dialog shows reference ${n}`)
})

When('the owner likes it in the dialog', async function () {
  await this.browserPage.click('#detail .vote-panel [data-reaction="like"]')
})

When('the owner comments {string} and dislikes it in the dialog', async function (comment) {
  await this.browserPage.fill('#reason', comment)
  await this.browserPage.click('#detail .vote-panel [data-reaction="dislike"]')
})

When('the owner presses Escape', async function () {
  await this.browserPage.keyboard.press('Escape')
})

Then('the dialog is closed', async function () {
  await eventually(async () => assert.equal(await this.browserPage.locator('#detail .detail').count(), 0), 'the dialog closed')
})

When('the owner opens reference {int} and goes back in the browser', async function (n) {
  await this.browserPage.click(`[data-card="${n - 1}"]`)
  await this.browserPage.locator('#detail .detail').waitFor()
  await this.browserPage.goBack()
})

When('the owner likes reference {int} on its card', async function (n) {
  await this.browserPage.click(`.tile [data-rate="${n - 1}"][data-reaction="like"]`)
})

Then('reference {int} is {string} in the board document', async function (n, vote) {
  await eventually(() => assert.equal(boardDoc(this).votes[`r${n}`]?.vote, vote), `reference ${n} is ${vote}`)
})

Then('reference {int} has no vote in the board document', async function (n) {
  await eventually(() => assert.equal(boardDoc(this).votes?.[`r${n}`]?.vote, undefined), `reference ${n} has no vote`)
})

When('the owner rates every reference left from the dialog', async function () {
  await this.browserPage.click('#rate-next')
  // The dialog walks the unrated references in order and closes itself after the last one.
  for (let guard = 0; guard < NAMES.length; guard++) {
    await this.browserPage.locator('#detail .vote-panel [data-reaction="like"]').waitFor()
    const title = await dialogTitle(this)
    await this.browserPage.click('#detail .vote-panel [data-reaction="like"]')
    // The dialog redraws between references, so it is judged once the move has settled.
    await new Promise(resolve => setTimeout(resolve, 1200))
    if (!await this.browserPage.locator('#detail .detail').count()) return
    assert.notEqual(await dialogTitle(this), title, 'the dialog did not advance')
  }
  throw new Error('the dialog never closed')
})

Then('the meter reads {string} and Refine is emphasised', async function (text) {
  await eventually(async () => {
    const meter = await this.browserPage.textContent('.page-head .meter-count')
    assert.ok(meter.includes(text), `the meter reads "${meter}"`)
    assert.match(await this.browserPage.getAttribute('#refine', 'class'), /\bprimary\b/)
  }, 'the meter is complete')
})

Then('reference {int} carries the comment {string} on its card and in the document', async function (n, comment) {
  assert.equal(boardDoc(this).votes[`r${n}`].comment, comment)
  const card = await this.browserPage.locator('.plane .tile').nth(n - 1).textContent()
  assert.ok(card.includes(comment), card)
  assert.ok(!card.includes(`Why reference ${n} matters.`), 'the comment did not replace the reason')
})

Then('no request was raised by rating', function () {
  const doc = boardDoc(this)
  assert.equal(doc.request.n, 1)
  assert.equal(agent.researchWork(this).handled, 1)
})

/* Questions */

When('the owner opens the questions', async function () {
  await openBoard(this)
  await waitForTiles(this, NAMES.length)
  await this.browserPage.click('#refine')
  await this.browserPage.locator('#chat').waitFor()
})

Then('question 1 offers the {int} liked references', async function (count) {
  const options = await this.browserPage.$$eval('input[name="choice"]', inputs => inputs.map(input => input.value).filter(Boolean))
  const liked = Object.entries(boardDoc(this).votes).filter(([, entry]) => entry.vote === 'like').map(([id]) => {
    const i = Number(id.slice(1)) - 1
    return `${NAMES[i]} · Pattern ${i + 1}`
  })
  assert.equal(options.length, count)
  assert.deepEqual(options, liked)
})

Then('question 1 offers the {int} agent directions', async function (count) {
  const options = await this.browserPage.$$eval('input[name="choice"]', inputs => inputs.map(input => input.value).filter(Boolean))
  assert.equal(options.length, count)
  assert.deepEqual(options, QUESTIONS.directions)
})

When('the owner picks the first option', async function () {
  const question = await this.browserPage.textContent('#chat legend')
  await this.browserPage.check('input[name="choice"] >> nth=0')
  // On the last question the primary action builds, which a later step does on purpose.
  if ((await this.browserPage.textContent('.question-actions .primary')).includes('Build')) return
  await this.browserPage.click('.question-actions .primary')
  await eventually(async () => assert.notEqual(await this.browserPage.textContent('#chat legend'), question), 'the next question shows')
})

When('the owner writes {string} and presses Enter', async function (text) {
  const question = await this.browserPage.textContent('#chat legend')
  await this.browserPage.check('input[name="choice"][value=""]')
  await this.browserPage.fill('#reply', text)
  await this.browserPage.press('#reply', 'Enter')
  await eventually(async () => assert.notEqual(await this.browserPage.textContent('#chat legend'), question), 'Enter moved to the next question')
})

When('the owner edits answer {int} to {string} with Shift and Enter for a new line', async function (n, text) {
  await this.browserPage.click(`[data-edit="${n - 1}"]`)
  await this.browserPage.locator('#reply:not([hidden])').waitFor()
  await this.browserPage.fill('#reply', text)
  await this.browserPage.press('#reply', 'Shift+Enter')
  await this.browserPage.type('#reply', 'and finance')
  assert.equal(await this.browserPage.inputValue('#reply'), `${text}\nand finance`)
  await this.browserPage.press('#reply', 'Enter')
})

Then('answer {int} is still picked', async function (n) {
  await eventually(async () => assert.equal(await this.browserPage.locator('.answer-layers li').count(), n - 1), `question ${n} shows`)
  assert.ok(await this.browserPage.isChecked('input[name="choice"] >> nth=0'), `answer ${n} was dropped`)
})

When('the owner builds the mockup', async function () {
  await this.browserPage.click('.question-actions .primary')
})

Then('the board asks the agent to build from {int} answers, the second written by the owner', async function (count) {
  await eventually(() => {
    const doc = boardDoc(this)
    assert.equal(doc.request.kind, 'build')
    assert.equal(doc.stage, 'building')
    assert.equal(doc.answers.length, count)
    assert.deepEqual(doc.answers.map(answer => answer.q), ['lead', 'audience', 'action'])
    assert.equal(doc.answers[1].custom, true)
    assert.match(doc.answers[1].a, /^Clients\s+and finance$/)
    assert.equal(doc.answers[2].a, QUESTIONS.action[0])
  }, 'the board sent a build request')
})

Then('the board shows the build progress', async function () {
  await this.browserPage.locator('.scene .stage-art').waitFor()
})

/* Mockup */

When('the agent ticks the first of {int} build steps', async function (count) {
  await openBoard(this)
  agent.writeWork(this, { progress: Array.from({ length: count }, (_, i) => ({ id: `b${i}`, text: `Build ${i + 1}`, done: i === 0 })) })
  synced(this)
})

Then('the board shows {int} of {int} steps done', async function (done, total) {
  await eventually(async () => {
    assert.equal(await this.browserPage.locator('.work > span').count(), total)
    assert.equal(await this.browserPage.locator('.work > span.done').count(), done)
  }, 'the build progress shows')
})

When('the agent publishes round {int}', function (n) {
  publishRound(this, n)
})

Then('round 1 shows full width in a sandboxed frame whose own script runs', async function () {
  await eventually(async () => assert.equal(await frameText(this), 'Round 1'), 'round 1 shows', 15000)
  const frame = this.browserPage.locator('.preview-wrap iframe')
  const sandbox = await frame.getAttribute('sandbox')
  assert.ok(sandbox.includes('allow-scripts') && !sandbox.includes('allow-same-origin'), sandbox)
  assert.match(await frame.getAttribute('srcdoc'), /<meta http-equiv="Content-Security-Policy" content="default-src 'none'/)
  const width = (await frame.boundingBox()).width
  assert.ok(width >= this.browserPage.viewportSize().width * 0.95, `the frame is ${width}px wide`)
  const inner = await (await frame.elementHandle()).contentFrame()
  assert.equal(await inner.evaluate(() => document.body.dataset.ran), 'yes')
})

When('the owner regenerates with {string}', async function (comment) {
  await this.browserPage.fill('#regen-note', comment)
  await this.browserPage.click('#regenerate')
})

When('the owner regenerates with no comment', async function () {
  await this.browserPage.fill('#regen-note', '')
  await this.browserPage.click('#regenerate')
})

Then('the board asks the agent to regenerate round {int} with {string}', async function (round, comment) {
  await eventually(() => {
    const { request } = boardDoc(this)
    assert.equal(request.kind, 'regenerate')
    assert.equal(request.round, round)
    assert.equal(request.comment, comment)
  }, 'the board sent a regenerate request')
})

Then('the board shows the build over round {int}', async function (n) {
  await this.browserPage.locator('.build-overlay').waitFor()
  assert.equal(await frameText(this), `Round ${n}`)
})

Then('the mockup is round {int}, labelled {string}', async function (n, comment) {
  await eventually(async () => {
    assert.equal(await frameText(this), `Round ${n}`)
    assert.ok((await this.browserPage.textContent('#round option:checked')).includes(comment))
  }, `round ${n} shows`, 15000)
})

When('the owner goes back', async function () {
  await this.browserPage.click('.page-head [data-back]')
})

Then('the mockup is round {int}', async function (n) {
  await eventually(async () => assert.equal(await frameText(this), `Round ${n}`), `round ${n} shows`)
  await eventually(() => assert.equal(boardDoc(this).current, n), `the board saved round ${n} as current`)
})

When('the owner picks round {int} from the round history', async function (n) {
  await this.browserPage.selectOption('#round', String(n))
})

When('the owner downloads the HTML', async function () {
  await eventually(async () => assert.equal(await frameText(this), 'Round 3'), 'round 3 shows', 15000)
  const [download] = await Promise.all([this.browserPage.waitForEvent('download'), this.browserPage.click('#download')])
  this.downloadName = download.suggestedFilename()
})

Then('the download is named {string}', function (name) {
  assert.equal(this.downloadName, name)
})

When('the agent writes a round that loads a web font', function () {
  fs.writeFileSync(path.join(this.researchDir, 'rounds/round-4.html'),
    '<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"></head><body>Round 4</body></html>')
  const work = agent.researchWork(this)
  agent.writeWork(this, { rounds: [...work.rounds, { n: 4, parent: 3, comment: '', name: 'Web font', summary: 'Loads a font.', file: 'rounds/round-4.html' }] })
})

Then('sync refuses the round', function () {
  const run = agent.sync(this)
  assert.equal(run.status, 1)
  assert.match(run.stderr, /round-4\.html/)
})

When('the owner views the board at phone width', async function () {
  await this.browserPage.setViewportSize({ width: 390, height: 844 })
})

Then('the comment form and the actions stay on screen', async function () {
  await eventually(async () => {
    const overflow = await this.browserPage.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px`)
    for (const selector of ['#regen-note', '#regenerate', '#polish', '#download']) {
      const box = await this.browserPage.locator(selector).boundingBox()
      assert.ok(box && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844, `${selector} is off screen`)
    }
  }, 'the phone layout keeps the controls on screen')
})

/* Hand-off */

When('the owner presses Continue to Polish', async function () {
  await openBoard(this)
  await eventually(async () => assert.equal(await frameText(this), 'Round 1'), 'round 1 shows', 15000)
  await this.browserPage.click('#polish')
})

Then('the board asks the agent to hand round {int} to {string}', async function (round, to) {
  await eventually(() => {
    const { request } = boardDoc(this)
    assert.equal(request.kind, 'handoff')
    assert.equal(request.to, to)
    assert.equal(request.round, round)
  }, `the board sent a hand-off to ${to}`)
})

Then('the board says {string} is starting', async function (tool) {
  const message = `${tool} is starting in ${HOST_NAMES[this.hostId]}.`
  await eventually(async () => assert.ok((await this.browserPage.textContent('body')).includes(message)), `the board says "${message}"`)
})

When('the owner opens the hand-off menu and presses Escape', async function () {
  await this.browserPage.click('#routes')
  await this.browserPage.locator('#routes-menu:not([hidden])').waitFor()
  await this.browserPage.keyboard.press('Escape')
})

When('the owner opens the hand-off menu and clicks outside it', async function () {
  await this.browserPage.click('#routes')
  await this.browserPage.locator('#routes-menu:not([hidden])').waitFor()
  await this.browserPage.mouse.click(5, 300)
})

Then('the hand-off menu is closed', async function () {
  await eventually(async () => assert.equal(await this.browserPage.locator('#routes-menu').isHidden(), true), 'the menu closed')
})

When('the owner opens the hand-off menu with ArrowDown and picks Review', async function () {
  await this.browserPage.focus('#routes')
  await this.browserPage.keyboard.press('ArrowDown')
  await this.browserPage.locator('#routes-menu:not([hidden])').waitFor()
  await this.browserPage.click('#review')
})
