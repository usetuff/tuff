import { test, expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { login } from './helpers.js'

/*
 * Two people in one task — `docs/specs/task-screen.md`, "Two people in one
 * description". Neither window is told of the other's change in time: the
 * socket is cut in both, so what each of them sends is what decides.
 */

type J = Record<string, unknown>
async function call(page: Page, method: string, path: string, body?: J): Promise<J> {
  return page.evaluate(
    async ([m, at, sent]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const r = await fetch(`/api${at}`, {
        method: m as string,
        headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(sent ? { body: JSON.stringify(sent) } : {}),
      })
      return { status: r.status, ...((await r.json().catch(() => ({}))) as object) }
    },
    [method, path, body ?? null] as const,
  )
}

async function aPage(browser: Browser, deaf = true, options: BrowserContextOptions = {}): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage()
  if (deaf) await page.routeWebSocket(/.*/, () => {})
  await login(page)
  return page
}

const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })

/** A task in Website with these lines for a description, and where it opens. */
async function aTask(page: Page, title: string, ...lines: string[]) {
  const me = (await call(page, 'GET', '/me')) as { workspace: { slug: string } }
  const { projects } = (await call(page, 'GET', '/projects')) as { projects: { id: string; name: string; slug: string }[] }
  const project = projects.find((x) => x.name === 'Website')!
  const made = (await call(page, 'POST', `/projects/${project.id}/tasks`, {
    title,
    ...(lines.length ? { body: { type: 'doc', content: lines.map(p) } } : {}),
  })) as { id: string }
  const { task } = (await call(page, 'GET', `/tasks/${made.id}`)) as { task: { number: number } }
  return { id: made.id, project: project.id, at: `/${me.workspace.slug}/${project.slug}/tasks/${task.number}` }
}

const linesOf = async (page: Page, id: string): Promise<string[]> => {
  const { task } = (await call(page, 'GET', `/tasks/${id}`)) as { task: { body: { content?: { content?: { text?: string }[] }[] } | null } }
  return (task.body?.content ?? []).map((b) => (b.content ?? []).map((c) => c.text ?? '').join(''))
}

/** The end of the line that says this, and these words typed there. */
async function typeAfter(page: Page, line: string, words: string) {
  await page.getByTestId('task-body').locator('p', { hasText: line }).first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(words)
}
const leave = (page: Page) => page.getByTestId('task-title').click()

const open = async (page: Page, at: string, line: string) => {
  await page.goto(at)
  await expect(page.getByTestId('task-body')).toContainText(line, { timeout: 15_000 })
}

test('two windows, two paragraphs: both changes are kept, and each window ends on both', async ({ browser }) => {
  test.setTimeout(90_000)
  const [one, two] = [await aPage(browser), await aPage(browser)]
  const task = await aTask(one, `Two at once ${Date.now()}`, 'First line', 'Second line', 'Third line')
  await Promise.all([open(one, task.at, 'Third line'), open(two, task.at, 'Third line')])

  await typeAfter(one, 'First line', ', from one')
  await typeAfter(two, 'Third line', ', from two')
  await leave(two)
  await expect.poll(() => linesOf(one, task.id)).toEqual(['First line', 'Second line', 'Third line, from two'])
  await leave(one)
  await expect.poll(() => linesOf(one, task.id)).toEqual(['First line, from one', 'Second line', 'Third line, from two'])
  /* What came back with the save is drawn, with no reload and no socket. */
  await expect(one.getByTestId('task-body')).toContainText('Third line, from two')

  /* The other window still shows what it had; typed on, it loses nothing. */
  await typeAfter(two, 'Second line', ', two again')
  await leave(two)
  const all = ['First line, from one', 'Second line, two again', 'Third line, from two']
  await expect.poll(() => linesOf(one, task.id)).toEqual(all)
  for (const line of all) await expect(two.getByTestId('task-body')).toContainText(line)
})

test('two windows, one paragraph: the words of both are there', async ({ browser }) => {
  test.setTimeout(90_000)
  const [one, two] = [await aPage(browser), await aPage(browser)]
  const task = await aTask(one, `One line ${Date.now()}`, 'Shared', 'Last')
  await Promise.all([open(one, task.at, 'Last'), open(two, task.at, 'Last')])
  await typeAfter(one, 'Shared', ' apples')
  await typeAfter(two, 'Shared', ' oranges')
  await leave(one)
  await expect.poll(async () => (await linesOf(one, task.id)).join('|')).toContain('apples')
  await leave(two)
  await expect.poll(async () => (await linesOf(one, task.id)).join('|')).toContain('oranges')
  const said = await linesOf(one, task.id)
  expect(said.join('|')).toContain('apples')
  expect(said.at(-1)).toBe('Last')
  await expect(two.getByTestId('task-body')).toContainText('apples')
})

test('a description opened and left untouched sends nothing over a newer one', async ({ browser }) => {
  test.setTimeout(60_000)
  const page = await aPage(browser)
  const task = await aTask(page, `Only read ${Date.now()}`, 'Old words')
  await open(page, task.at, 'Old words')
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && r.url().includes(`/api/tasks/${task.id}`)) sent.push(r.postData() ?? '')
  })
  await page.getByTestId('task-body').locator('p').first().click()
  await call(page, 'PATCH', `/tasks/${task.id}`, { body: { type: 'doc', content: [p('New words')] } })
  expect(sent).toHaveLength(1)
  await leave(page)
  await page.waitForTimeout(600)
  expect(sent, 'the one above is the test’s own').toHaveLength(1)
  expect(await linesOf(page, task.id)).toEqual(['New words'])
})

test('a description that ends in code sends nothing for the line under it, and keeps what is written there', async ({ browser }) => {
  test.setTimeout(60_000)
  const page = await aPage(browser)
  const task = await aTask(page, `Trace ${Date.now()}`)
  const code = { type: 'codeBlock', attrs: { language: null }, content: [{ type: 'text', text: 'at submit (app/checkout.ts:42)' }] }
  await call(page, 'PATCH', `/tasks/${task.id}`, { body: { type: 'doc', content: [p('It broke'), code] } })
  await open(page, task.at, 'It broke')
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && r.url().includes(`/api/tasks/${task.id}`)) sent.push(r.postData() ?? '')
  })
  const body = page.getByTestId('task-body')
  await body.locator('p').first().click()
  await expect(body.locator('p')).toHaveCount(2)
  await leave(page)
  await page.waitForTimeout(1000)
  expect(sent).toEqual([])
  await body.locator('p').last().click()
  await page.keyboard.type('Twice today')
  await leave(page)
  await expect.poll(() => linesOf(page, task.id)).toEqual(['It broke', 'at submit (app/checkout.ts:42)', 'Twice today'])
})

test('a comment said while a word is typed and taken back is drawn when the typing settles', async ({ browser }) => {
  test.setTimeout(60_000)
  const [page, other] = [await aPage(browser, false), await aPage(browser)]
  const task = await aTask(other, `Heard ${Date.now()}`, 'As it was')
  await open(page, task.at, 'As it was')
  await typeAfter(page, 'As it was', 'x')
  await call(other, 'POST', `/tasks/${task.id}/comments`, { body: { type: 'doc', content: [p('Said meanwhile')] } })
  await page.waitForTimeout(300)
  await page.keyboard.press('Backspace')
  await leave(page)
  await expect(page.locator('[data-comment]').filter({ hasText: 'Said meanwhile' })).toBeVisible({ timeout: 10_000 })
  expect(await linesOf(other, task.id)).toEqual(['As it was'])
})

test('words typed go with the task being left, and with a page closed', async ({ browser }) => {
  test.setTimeout(90_000)
  const page = await aPage(browser)
  /* With the service worker in charge, as on every visit but the first: it
     stands between the page and the network, and the page is about to go. */
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), { timeout: 15_000 }).toBe(true)
  const task = await aTask(page, `Left typing ${Date.now()}`, 'Begun')
  await open(page, task.at, 'Begun')
  await typeAfter(page, 'Begun', ' and gone back')
  await page.goBack()
  await expect.poll(() => linesOf(page, task.id)).toEqual(['Begun and gone back'])

  const other = await aPage(browser)
  await open(other, task.at, 'Begun')
  await typeAfter(other, 'Begun', ', then closed')
  await other.close({ runBeforeUnload: false })
  await expect.poll(() => linesOf(page, task.id), { timeout: 10_000 }).toEqual(['Begun and gone back, then closed'])
})

test('a save that did not get through keeps the words and sends them the next time', async ({ browser }) => {
  test.setTimeout(60_000)
  /* With no service worker: it sends the saves itself, where a test cannot refuse one. */
  const page = await aPage(browser, true, { serviceWorkers: 'block' })
  const task = await aTask(page, `No answer ${Date.now()}`, 'Kept')
  await open(page, task.at, 'Kept')
  let refuse = true
  await page.route(`**/api/tasks/${task.id}`, (route) =>
    refuse && route.request().method() === 'PATCH' ? route.abort('connectionfailed') : route.continue(),
  )
  const failed = page.waitForEvent('requestfailed', (r) => r.method() === 'PATCH')
  await typeAfter(page, 'Kept', ' here')
  await leave(page)
  await failed
  await expect(page.getByTestId('task-body')).toContainText('Kept here')
  expect(await linesOf(page, task.id)).toEqual(['Kept'])
  refuse = false
  await page.getByTestId('task-body').locator('p').first().click()
  await leave(page)
  await expect.poll(() => linesOf(page, task.id)).toEqual(['Kept here'])
})

test('a label put on in each window: the task carries both', async ({ browser }) => {
  test.setTimeout(90_000)
  const [one, two] = [await aPage(browser), await aPage(browser)]
  const n = Date.now()
  const task = await aTask(one, `Labels ${n}`, 'Labelled')
  const ids: string[] = []
  for (const name of [`Red ${n}`, `Blue ${n}`]) {
    const r = (await call(one, 'POST', `/projects/${task.project}/labels`, { name })) as { id?: string; label?: { id: string } }
    ids.push(r.label?.id ?? r.id!)
  }
  await Promise.all([open(one, task.at, 'Labelled'), open(two, task.at, 'Labelled')])
  for (const [page, id, name] of [
    [one, ids[0]!, `Red ${n}`],
    [two, ids[1]!, `Blue ${n}`],
  ] as const) {
    await page.locator('[data-labels]').first().click()
    await page.getByTestId('label-search').fill(name)
    const took = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes(`/api/tasks/${task.id}`))
    await page.locator(`[data-label-pick="${id}"]`).click()
    expect(JSON.parse((await took).request().postData() ?? '{}')).toEqual({ labels_add: [id] })
    await page.keyboard.press('Escape')
  }
  const { task: now } = (await call(one, 'GET', `/tasks/${task.id}`)) as { task: { labels: { id: string }[] } }
  expect(now.labels.map((l) => l.id).sort()).toEqual([...ids].sort())
})
