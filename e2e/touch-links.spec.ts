import { test, expect, type Locator, type Page } from '@playwright/test'
import { login } from './helpers.js'

/**
 * A link in a body under a finger — `docs/specs/rich-text.md`, "A link is
 * followed with ⌘, or with a finger".
 */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

const link = (text: string, href: string) => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] })
const words = (text: string) => ({ type: 'text', text })
const para = (...content: unknown[]) => ({ type: 'paragraph', content })
const BODY = {
  type: 'doc',
  content: [
    para(words('The brief is '), link('on the drive', 'https://example.com/brief'), words(' for now.')),
    para(words('Written out: https://example.com/plain and more.')),
    para(words('Nothing to press here.')),
    ...Array.from({ length: 30 }, (_, i) => para(words(`Line ${i + 1} to scroll past.`))),
  ],
}

/** The same body in a task, a document and an announcement of Website, by their addresses. */
async function three(page: Page): Promise<{ task: string; file: string; post: string }> {
  return page.evaluate(async (body) => {
    const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const headers = { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` }
    const call = async (path: string, method = 'GET', said?: unknown) => {
      const r = await fetch(`/api${path}`, { method, headers, ...(said ? { body: JSON.stringify(said) } : {}) })
      if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`)
      return r.json()
    }
    const me = (await call('/me')) as { workspace: { slug: string } }
    const { projects } = (await call('/projects')) as { projects: { id: string; slug: string; name: string }[] }
    const p = projects.find((x) => x.name === 'Website')!
    const n = Date.now()
    const task = (await call(`/projects/${p.id}/tasks`, 'POST', { title: `Pressed ${n}` })) as { id: string }
    await call(`/tasks/${task.id}`, 'PATCH', { body })
    const file = (await call(`/projects/${p.id}/files`, 'POST', { name: `Pressed ${n}`, body })) as { id: string }
    const post = (await call(`/projects/${p.id}/posts`, 'POST', { title: `Pressed ${n}`, body })) as { id: string }
    const at = `/${me.workspace.slug}/${p.slug}`
    const number = async (path: string, key: string) => ((await call(path)) as Record<string, { number: number }>)[key]!.number
    return {
      task: `${at}/tasks/${await number(`/tasks/${task.id}`, 'task')}`,
      file: `${at}/files/${await number(`/files/${file.id}`, 'file')}`,
      post: `${at}/posts/${await number(`/posts/${post.id}`, 'post')}`,
    }
  }, BODY)
}

/* What was opened, said rather than opened: nothing here leaves this machine. */
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)

async function openBody(page: Page, address: string, testId: string): Promise<Locator> {
  await page.goto(address)
  const body = page.getByTestId(testId)
  /* An announcement is only read until Edit; the other two are open to write in. */
  await expect(body).toHaveAttribute('contenteditable', testId === 'post-body' ? 'false' : 'true', { timeout: 15_000 })
  await expect(body.getByText('on the drive')).toBeVisible()
  return body
}

/** A finger held down for a while, or drawn across the page, as the browser hears one. */
async function touch(page: Page, target: Locator, { hold = 0, up = 0 }: { hold?: number; up?: number }) {
  const box = (await target.boundingBox())!
  const x = Math.round(box.x + box.width / 2)
  const y = Math.round(box.y + box.height / 2)
  const cdp = await page.context().newCDPSession(page)
  const at = (dy: number) => [{ x, y: y - dy, id: 1 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
  if (hold) await page.waitForTimeout(hold)
  for (let i = 1; up && i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at((up * i) / 8) })
    await page.waitForTimeout(16)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test('a tap on a link opens it in a task, a document and an announcement, and offers Open link where somebody is writing', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.addInitScript(() => {
    const said: string[] = []
    ;(window as unknown as { __opened: string[] }).__opened = said
    window.open = ((u: string) => {
      said.push(String(u))
      return null
    }) as typeof window.open
  })
  await login(page)
  const at = await three(page)
  const control = page.locator('[data-open-link]')

  for (const [address, testId] of [
    [at.task, 'task-body'],
    [at.file, 'file-body'],
    [at.post, 'post-body'],
  ] as const) {
    const body = await openBody(page, address, testId)
    const drive = body.locator('a', { hasText: 'on the drive' })

    // Nobody writing: a tap opens it, a link made and an address written out alike, and no caret goes in.
    await drive.tap()
    expect(await opened(page), testId).toEqual(['https://example.com/brief'])
    await expect(body).not.toBeFocused()
    await expect(control).toHaveCount(0)
    await body.locator('a', { hasText: 'example.com/plain' }).tap()
    expect(await opened(page), testId).toEqual(['https://example.com/brief', 'https://example.com/plain'])
    await expect(body).not.toBeFocused()

    if (testId === 'post-body') {
      await page.getByTestId('post-menu').tap()
      await page.getByTestId('edit-post').tap()
      await expect(body).toHaveAttribute('contenteditable', 'true')
    }

    // Writing: the tap moves the caret and opens nothing; Open link comes up, and nothing moves for it.
    await body.getByText('Nothing to press here.').tap()
    await expect(body).toBeFocused()
    await page.waitForTimeout(500)
    const before = (await drive.boundingBox())!
    await drive.tap()
    await expect(control).toBeVisible()
    await expect(body).toBeFocused()
    expect((await opened(page)).length, testId).toBe(2)
    const after = (await drive.boundingBox())!
    expect(after.y).toBe(before.y)
    const box = (await control.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    expect(box.y >= after.y + after.height || box.y + box.height <= after.y, 'beside the link, not over it').toBe(true)

    // Away with the caret.
    await body.getByText('Nothing to press here.').tap()
    await expect(control).toHaveCount(0)

    // And pressed, it opens; the words keep the caret.
    await page.waitForTimeout(500)
    await drive.tap()
    await control.tap()
    expect((await opened(page)).at(-1), testId).toBe('https://example.com/brief')
    expect((await opened(page)).length, testId).toBe(3)
    await expect(control).toHaveCount(0)
    await expect(body).toBeFocused()
  }
})

test('a scroll that starts on a link, a long press and a mouse open nothing', async ({ page }) => {
  test.setTimeout(60_000)
  await page.addInitScript(() => {
    const said: string[] = []
    ;(window as unknown as { __opened: string[] }).__opened = said
    window.open = ((u: string) => {
      said.push(String(u))
      return null
    }) as typeof window.open
  })
  await login(page)
  const at = await three(page)
  const body = await openBody(page, at.task, 'task-body')
  const drive = body.locator('a', { hasText: 'on the drive' })

  const top = (await drive.boundingBox())!.y
  await touch(page, drive, { up: 160 })
  await expect.poll(async () => (await drive.boundingBox())!.y).toBeLessThan(top - 40)
  expect(await opened(page)).toEqual([])
  await expect(body).not.toBeFocused()

  await drive.scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await touch(page, drive, { hold: 900 })
  expect(await opened(page)).toEqual([])

  // A mouse is as it was: a press puts the caret in, and ⌘ follows.
  await page.reload()
  await expect(body).toHaveAttribute('contenteditable', 'true', { timeout: 15_000 })
  await drive.click()
  await expect(body).toBeFocused()
  expect(await opened(page)).toEqual([])
  await expect(page.locator('[data-open-link]')).toHaveCount(0)
  await drive.click({ modifiers: ['ControlOrMeta'] })
  expect(await opened(page)).toEqual(['https://example.com/brief'])
})
