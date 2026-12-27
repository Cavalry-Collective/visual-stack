import { Given, Then, When } from '@cucumber/cucumber'
import assert from 'node:assert/strict'
import fs from 'node:fs'

async function eventually (check, what, timeout = 5000) {
  const start = Date.now()
  let lastError
  while (Date.now() - start < timeout) {
    try { return await check() } catch (error) { lastError = error }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`${what}\n${lastError}`)
}

const textFrame = world => world.browserPage.frame({ url: /\/(page|api\/version)/ })
const settled = world => textFrame(world).waitForFunction(() => document.querySelector('main .run'))

/** Screen boxes of some words. They may be split over runs; `side` picks the
    column when both hold them. */
async function wordBoxes (world, words, side = null) {
  await settled(world)
  const boxes = await textFrame(world).evaluate(([wanted, column]) => {
    for (const line of document.querySelectorAll(column ? `.line[data-side=${column}]` : '.line')) {
      const nodes = []
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.parentElement.closest('.run')) nodes.push(node)
      const at = nodes.map(node => node.data).join('').indexOf(wanted)
      if (at < 0) continue
      let passed = 0
      const out = []
      for (const node of nodes) {
        const from = Math.max(0, at - passed), to = Math.min(node.length, at + wanted.length - passed)
        if (to > from) {
          const range = document.createRange()
          range.setStart(node, from); range.setEnd(node, to)
          out.push(...[...range.getClientRects()].map(r => ({ x: r.x, y: r.y, w: r.width, h: r.height })))
        }
        passed += node.length
      }
      return out
    }
    return null
  }, [words, side])
  assert.ok(boxes?.length, `"${words}" is on the page`)
  const frame = await world.browserPage.locator('#frame').boundingBox()
  return boxes.map(box => ({ ...box, x: box.x + frame.x, y: box.y + frame.y }))
}
async function drag (world, first, last = first, side = null) {
  const from = (await wordBoxes(world, first, side))[0], to = (await wordBoxes(world, last, side)).at(-1)
  const mouse = world.browserPage.mouse
  await mouse.move(from.x + 0.5, from.y + from.h / 2)
  await mouse.down()
  await mouse.move(to.x + to.w / 2, to.y + to.h / 2, { steps: 4 })
  await mouse.move(to.x + to.w - 0.5, to.y + to.h / 2)
  await mouse.up()
}
async function write (world, note) {
  const editor = world.browserPage.locator('#composer.on textarea.cnote')
  await editor.waitFor()
  await editor.fill(note)
  await editor.press('Enter')
  await eventually(() => { world.byNote(note) }, 'the comment reaches the server')
}
async function carriesMark (world, words, side) {
  await eventually(async () => {
    const [target] = await wordBoxes(world, words, side)
    const bars = await world.browserPage.locator('#overlay .mark .bar').evaluateAll(nodes =>
      nodes.filter(node => node.checkVisibility()).map(node => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width } }))
    assert.ok(bars.some(bar => Math.abs(bar.x - target.x) < 2 && Math.abs(bar.y - target.y) < 3 && Math.abs(bar.w - target.w) < 3),
      `no mark at ${JSON.stringify(target)}: ${JSON.stringify(bars)}`)
  }, `"${words}" carries a mark`)
}

Given('a text file is under review', async function (text) { await this.startTextReview(text + '\n') })

Then('the text shows line {int} as {string}', async function (line, words) {
  await eventually(async () => assert.equal(
    await textFrame(this).locator(`.line[data-line="${line}"]`).first().textContent(), words), 'the line is shown as written')
})
Then('the workspace offers no page controls', async function () {
  for (const id of ['#sizeSwitch', '#zoombar', '.window-bar', '#toolbar [data-tool=move]']) {
    assert.equal(await this.browserPage.locator(id).isVisible(), false, id)
  }
})
Then('the text is shown {string}', async function (look) {
  await eventually(async () => assert.equal(
    await textFrame(this).locator('main').getAttribute('data-look'), look), `the text is ${look}`)
})
When('the reviewer looks at the text {string}', async function (look) {
  await this.browserPage.locator('#lookSwitch button', { hasText: look }).click({ force: true })
  await this.browserPage.waitForTimeout(250)
})
When('the reviewer drags across {string} and writes {string}', async function (words, note) {
  await drag(this, words)
  await write(this, note)
})
When('the reviewer drags across {string}', async function (words) { await drag(this, words) })
When('the reviewer drags from {string} to {string} and writes {string}', async function (first, last, note) {
  const split = await textFrame(this).locator('main[data-look=split]').count()
  await drag(this, first, last, split ? 'after' : null)
  await write(this, note)
})
When('the reviewer clicks the line {string} and writes {string}', async function (words, note) {
  const [box] = await wordBoxes(this, words)
  await this.browserPage.mouse.click(box.x + 20, box.y + box.h / 2)
  await write(this, note)
})
When('the reviewer picks the {string} tool', async function (tool) {
  await this.browserPage.locator(`#toolbar [data-tool=${tool}]`).click()
})
Then('the words {string} carry a mark', async function (words) { await carriesMark(this, words, null) })
Then('the words {string} carry a mark in the {string} column', async function (words, side) { await carriesMark(this, words, side) })

Then('the review holds a delete of {string}', async function (words) {
  await eventually(() => {
    const strike = this.stored().find(comment => comment.kind === 'strike')
    assert.equal(strike?.text, words)
  }, 'the delete is saved')
})
Then('the comment {string} quotes {string} and {string}', function (note, first, second) {
  assert.deepEqual(this.byNote(note).passage.ranges.map(range => range.text), [first, second])
})
Then('the comment {string} is on words from v1', function (note) {
  const { passage } = this.byNote(note)
  assert.deepEqual(passage.ranges.map(range => [range.side, range.text]), [['before', 'Monday']])
  assert.equal(passage.against, 1)
})
Then('the comment {string} is only on words from the current text', function (note) {
  const { ranges } = this.byNote(note).passage
  assert.ok(ranges.every(range => range.side === 'after'))
  assert.equal(ranges[0].text, 'Every support request goes into one shared inbox from 1 February.')
})
Then('the reviewer is told the words are from the earlier version', async function () {
  await this.browserPage.getByText('Those words are from the earlier version').waitFor()
  assert.equal(this.stored().some(comment => comment.kind === 'strike'), false)
})
Then('the brief says {string}', function (words) {
  const brief = fs.readFileSync(`${this.store}/brief.md`, 'utf8')
  assert.ok(brief.includes(words), brief)
})

When('the agent rewrites {string} as {string} and publishes {string}', function (was, now, label) {
  const text = fs.readFileSync(this.page, 'utf8')
  assert.ok(text.includes(was))
  fs.writeFileSync(this.page, text.replace(was, now))
  const run = this.cli('publish', ...this.subjectArgs(), '--label', label)
  assert.equal(run.status, 0, run.stderr)
})
When('the agent adds a line above and publishes {string}', function (label) {
  fs.writeFileSync(this.page, 'A short note first.\n\n' + fs.readFileSync(this.page, 'utf8'))
  assert.equal(this.cli('publish', ...this.subjectArgs(), '--label', label).status, 0)
})
When('the reviewer takes the new version', async function () {
  await this.browserPage.locator('#workBanner.on #btnRefresh').click()
  await this.browserPage.locator('#compareWith').waitFor()
  await textFrame(this).locator('[data-change]').first().waitFor()
})
When('the reviewer steps back a version', async function () { await this.browserPage.locator('#tlPrev').click() })
Then('the comparison counts {string}', async function (count) {
  await eventually(async () => assert.equal(await this.browserPage.locator('#changeCount').textContent(), count), 'the count')
})
Then('{string} is shown as taken out', async function (words) {
  await textFrame(this).locator('.run.gone', { hasText: words }).waitFor()
})
Then('{string} is shown as put in', async function (words) {
  await textFrame(this).locator('.run.added', { hasText: words }).waitFor()
})
When('the window narrows to a phone', async function () {
  await this.browserPage.setViewportSize({ width: 390, height: 844 })
})
Then('no part of the text runs past the edge of the window', async function () {
  await eventually(async () => {
    const box = await this.browserPage.locator('#frame').boundingBox()
    assert.ok(box.x + box.width <= 390.5, `the page ends at ${box.x + box.width}`)
    assert.ok(await textFrame(this).evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }, 'the text fits')
})
