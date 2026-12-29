import { test, expect, type Browser, type Page } from '@playwright/test'
import { add, docKept, login, openProject, storedDoc } from './helpers.js'

/**
 * Two people in one document. Each sees the
 * other's words as they are typed and the other's caret where it is, and
 * nothing either of them typed is lost.
 */

async function aPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await login(page)
  return page
}

/** The document, open and bound to the shared state. */
async function together(page: Page) {
  await expect(page.locator('[data-together]')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('file-body')).toHaveAttribute('contenteditable', 'true')
}

test('two pages write one document at once, see each other’s caret, and lose nothing', async ({ browser }) => {
  test.setTimeout(90_000)
  const first = await aPage(browser)
  await openProject(first, 'Website')
  await first.getByTestId('tool-files').click()
  const name = `Together ${Date.now()}`
  await add(first, 'new-document', name)
  await first.locator('[data-file]').filter({ hasText: name }).first().locator('[data-open-file]').click()
  await expect(first.getByTestId('file-name')).toHaveValue(name, { timeout: 15_000 })
  await together(first)

  const second = await aPage(browser)
  await second.goto(first.url())
  await together(second)

  // A line from the first page reaches the second as it is typed.
  await first.getByTestId('file-body').click()
  await first.keyboard.type('First line from one.')
  await expect(second.getByTestId('file-body')).toContainText('First line from one.', { timeout: 5_000 })

  // Both at once, on lines of their own.
  await first.keyboard.press('Enter')
  await second.getByTestId('file-body').click()
  await second.keyboard.press('ControlOrMeta+ArrowDown')
  await second.keyboard.press('End')
  await second.keyboard.press('Enter')
  await Promise.all([
    first.keyboard.type('Alpha alpha alpha alpha.', { delay: 15 }),
    second.keyboard.type('Beta beta beta beta.', { delay: 15 }),
  ])
  for (const page of [first, second]) {
    const body = page.getByTestId('file-body')
    await expect(body).toContainText('First line from one.', { timeout: 5_000 })
    await expect(body).toContainText('Alpha alpha alpha alpha.', { timeout: 5_000 })
    await expect(body).toContainText('Beta beta beta beta.', { timeout: 5_000 })
  }

  // Each sees the other's caret, with a name on it, and not their own.
  for (const page of [first, second]) {
    const caret = page.getByTestId('file-body').locator('[data-caret]')
    await expect(caret).toHaveCount(1, { timeout: 5_000 })
    await expect(caret).not.toHaveText('')
  }

  /*
   * An edit reaches the other page inside the budget — a hundred
   * milliseconds on the same server. Timed in the pages, on the one clock
   * this machine has: from just before the words go in on one page to the
   * moment the other page's body holds them. Asserted with room for four
   * browsers on one machine; the number is printed.
   */
  await second.evaluate(() => {
    const body = document.querySelector('[data-testid="file-body"]')!
    ;(window as unknown as { arrived: Promise<number> }).arrived = new Promise<number>((done) => {
      const watch = new MutationObserver(() => {
        if (body.textContent?.includes('Quick.')) {
          watch.disconnect()
          done(Date.now())
        }
      })
      watch.observe(body, { childList: true, subtree: true, characterData: true })
    })
  })
  const sent = await first.evaluate(() => Date.now())
  await first.keyboard.insertText(' Quick.')
  const took = (await second.evaluate(() => (window as unknown as { arrived: Promise<number> }).arrived)) - sent
  console.log(`  an edit reached the other page in ${took} ms`)
  expect(took).toBeLessThan(300)

  // Kept: the second page, read afresh, has every word.
  await first.getByTestId('file-name').click()
  await expect(first.getByText(/Version \d+/)).toBeVisible()
  await second.reload()
  const body = second.getByTestId('file-body')
  for (const words of ['First line from one.', 'Alpha alpha alpha alpha.', 'Beta beta beta beta.', 'Quick.']) {
    await expect(body).toContainText(words, { timeout: 15_000 })
  }
  await first.context().close()
  await second.context().close()
})

/*
 * Typed into at once: the keys pressed while the editor is handed over to
 * the shared state land in the body. The caret was handed over only if the
 * body had it at the render before the press, so one time in three the
 * words went to no field — and a letter that is a shortcut opened a new
 * task instead.
 */
test('a new document typed into at once keeps every word', async ({ page }) => {
  await login(page)
  await openProject(page, 'Website')
  await page.getByTestId('tool-files').click()
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('docs-add').click()
    await page.getByTestId('create-new-document').click()
    await expect(page.getByTestId('file-name')).toHaveValue('Untitled', { timeout: 15_000 })
    const body = page.getByTestId('file-body')
    await body.click()
    await page.keyboard.type(`Quick words ${i}`)
    /* Left: saved, and the shared editor has the words. */
    await page.getByTestId('file-name').click()
    await together(page)
    await expect(body).toContainText(`Quick words ${i}`)
    await expect(page.getByTestId('new-title')).toHaveCount(0)
    await page.getByTestId('tool-files').click()
  }
})

/*
 * Typed before the room has answered.
 * The room's answer is held back here, for a moment or for good,
 * as a slow line or a busy server holds it; what was typed meanwhile used
 * to be kept only by leaving the body.
 */
async function roomAnswers(page: Page, after: number | 'never', joins = 0) {
  /* Before the first page is loaded: only then is every socket routed. */
  await page.routeWebSocket(/\/ws\/docs\//, async (ws) => {
    if (joins) await new Promise((r) => setTimeout(r, joins))
    const room = ws.connectToServer()
    room.onMessage((m) => {
      if (after !== 'never') setTimeout(() => ws.send(m), after)
    })
  })
}

/** A new document, open, with the caret in its body. */
async function newDocument(page: Page) {
  await openProject(page, 'Website')
  await page.getByTestId('tool-files').click()
  await page.getByTestId('docs-add').click()
  await page.getByTestId('create-new-document').click()
  await expect(page.getByTestId('file-name')).toHaveValue('Untitled', { timeout: 15_000 })
  await page.getByTestId('file-body').click()
}

/** The words of a body, a line for each block. */
const linesOf = (body: unknown): string[] => {
  const text = (n: { text?: string; content?: unknown[] }): string =>
    (n.text ?? '') + (n.content ?? []).map((k) => text(k as never)).join('')
  return ((body as { content?: unknown[] })?.content ?? []).map((n) => text(n as never))
}

test('words typed across the moment the room answers are all kept, once, in their place', async ({ page }) => {
  await roomAnswers(page, 1200)
  await login(page)
  await newDocument(page)
  const said = 'Typed before the room answered, and while it did, and after.'
  await page.keyboard.type(said, { delay: 50 })
  await expect(page.locator('[data-together]')).toBeVisible()
  const body = page.getByTestId('file-body')
  await expect(body).toBeFocused()
  await expect(body).toHaveText(said)
  await docKept(page, said)
  expect(linesOf((await storedDoc(page)).body)).toEqual([said])
})

test('a formula being written as the room answers is finished where it was begun', async ({ page }) => {
  await roomAnswers(page, 1200)
  await login(page)
  await newDocument(page)
  await page.keyboard.type('Above')
  await page.keyboard.press('Enter')
  await page.keyboard.type('$$')
  await page.keyboard.press('Enter')
  const latex = 'a^2 + b^2 = c^2 + d^2 + e^2 + f^2 + g^2'
  await page.keyboard.type(latex, { delay: 60 })
  const block = page.getByTestId('file-body').locator('[data-formula-block]')
  await expect(block.locator('pre')).toContainText(latex)
  await expect(page.locator('[data-together]')).toHaveCount(0)
  /* Left, and the shared editor has it. */
  await page.keyboard.press('Escape')
  await together(page)
  /* Chosen whole, as Escape leaves it: drawn, its code put away. */
  await expect(block.locator('[data-formula] .katex-display')).toBeVisible()
  await expect(block.locator('pre')).toBeHidden()
  await docKept(page, latex)
  expect(linesOf((await storedDoc(page)).body).filter(Boolean)).toEqual(['Above', latex])
})

test('words typed into a page that is closed before the room answers are kept', async ({ page }) => {
  await roomAnswers(page, 'never')
  await login(page)
  await newDocument(page)
  await page.keyboard.type('Closed at once')
  await expect(page).toHaveURL(/\/files\/[^/]+$/)
  const at = page.url()
  const context = page.context()
  await page.close({ runBeforeUnload: true })
  const after = await context.newPage()
  await after.goto(at)
  await docKept(after, 'Closed at once')
})

test('with no room at all, what is typed is saved after a pause, and what is typed while it is being saved', async ({ browser }) => {
  /* With no service worker: it sends the saves itself, where a test cannot hold one. */
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage()
  await roomAnswers(page, 'never')
  await login(page)
  await newDocument(page)
  /* Without the body being left. */
  await page.keyboard.type('One')
  await docKept(page, 'One')

  let held = 0
  await page.route(/\/api\/files\/[^/]+$/, async (route) => {
    if (route.request().method() === 'PATCH' && held++ === 0) await new Promise((r) => setTimeout(r, 1500))
    await route.continue()
  })
  const body = page.getByTestId('file-body')
  await page.keyboard.type(' two')
  await page.getByTestId('file-name').click()
  await expect.poll(() => held).toBe(1)
  await body.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' three')
  await docKept(page, 'One two three')
  expect(linesOf((await storedDoc(page)).body)).toEqual(['One two three'])
  await expect(body).toHaveText('One two three')
})

test('typed before the room answers beside somebody already writing, neither loses a word', async ({ browser }) => {
  test.setTimeout(60_000)
  const first = await aPage(browser)
  await newDocument(first)
  await together(first)
  await first.getByTestId('file-body').click()
  await first.keyboard.type('Shared line')
  await docKept(first, 'Shared line')

  const second = await (await browser.newContext()).newPage()
  await roomAnswers(second, 0, 2500)
  await login(second)
  await second.goto(first.url())
  const late = second.getByTestId('file-body')
  await expect(late).toHaveText('Shared line', { timeout: 15_000 })
  await late.click()
  await second.keyboard.press('End')
  await second.keyboard.type(' and the late one')
  await expect(second.locator('[data-together]')).toHaveCount(0)
  /* A line above it, written meanwhile. */
  await first.keyboard.press('Home')
  await first.keyboard.type('Written first')
  await first.keyboard.press('Enter')

  await together(second)
  await second.keyboard.type(', still typing')
  const both = ['Written first', 'Shared line and the late one, still typing']
  /* Contains, as the other's caret stands in the line with their name on it. */
  for (const page of [first, second]) {
    const lines = page.getByTestId('file-body').locator('p')
    await expect(lines).toHaveCount(2)
    for (const [i, line] of both.entries()) await expect(lines.nth(i)).toContainText(line)
  }
  await docKept(first, ...both)
  expect(linesOf((await storedDoc(first)).body)).toEqual(both)
  await first.context().close()
  await second.context().close()
})

/*
 * And what is saved without a room takes nothing of anybody else's — found
 * by the review of the above: each save used to say the document was what
 * this page's editor held.
 */
test('saved again and again without a room, beside somebody writing, both keep every line', async ({ browser }) => {
  test.setTimeout(90_000)
  const first = await aPage(browser)
  await newDocument(first)
  await together(first)
  await first.getByTestId('file-body').click()
  await first.keyboard.type('Shared line')
  await docKept(first, 'Shared line')

  const second = await (await browser.newContext()).newPage()
  await roomAnswers(second, 'never')
  await login(second)
  await second.goto(first.url())
  const alone = second.getByTestId('file-body')
  await expect(alone).toHaveText('Shared line', { timeout: 15_000 })

  const lines = ['Shared line']
  for (const turn of ['one', 'two', 'three']) {
    /* A new line of the first's at the end, and the second's own on the first line. */
    await first.keyboard.press('ControlOrMeta+End')
    await first.keyboard.press('Enter')
    await first.keyboard.type(`Theirs ${turn}`)
    lines.push(`Theirs ${turn}`)
    await docKept(first, `Theirs ${turn}`)
    await alone.locator('p').first().click()
    await second.keyboard.press('End')
    await second.keyboard.type(`, mine ${turn}`)
    lines[0] += `, mine ${turn}`
    await second.getByTestId('file-name').click()
    await docKept(first, `mine ${turn}`)
    expect(linesOf((await storedDoc(first)).body)).toEqual(lines)
  }
  const body = first.getByTestId('file-body').locator('p')
  for (const [i, line] of lines.entries()) await expect(body.nth(i)).toContainText(line)
  await first.context().close()
  await second.context().close()
})

test('a document typed into as it was last week, and left, keeps what was written since', async ({ browser }) => {
  test.setTimeout(90_000)
  const first = await aPage(browser)
  await newDocument(first)
  await together(first)
  await first.getByTestId('file-body').click()
  await first.keyboard.type('Monday')
  await docKept(first, 'Monday')

  const second = await (await browser.newContext()).newPage()
  await roomAnswers(second, 'never')
  await login(second)
  await second.goto(first.url())
  const kept = second.getByTestId('file-body')
  await expect(kept).toHaveText('Monday', { timeout: 15_000 })
  await second.getByTestId('close-file').click()
  await expect(kept).toHaveCount(0)

  await first.keyboard.press('Enter')
  await first.keyboard.type('Tuesday')
  await first.keyboard.press('Enter')
  await first.keyboard.type('Wednesday')
  await docKept(first, 'Wednesday')

  /* Opened again on what it said then, the server slow to say what it says now. */
  await second.route(/\/api\/files\/[0-9a-f-]{36}$/, async (route) => {
    if (route.request().method() === 'GET') await new Promise((r) => setTimeout(r, 2000))
    await route.continue()
  })
  await second.goBack()
  await expect(kept).toHaveText('Monday', { timeout: 1500 })
  await kept.click()
  await second.keyboard.press('End')
  await second.keyboard.type(', the second')
  await second.getByTestId('close-file').click()

  await docKept(first, 'the second')
  expect(linesOf((await storedDoc(first)).body)).toEqual(['Monday, the second', 'Tuesday', 'Wednesday'])
  await first.context().close()
  await second.context().close()
})
