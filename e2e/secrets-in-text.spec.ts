import { expect, type Page, test } from '@playwright/test'
import { login } from './helpers.js'

/**
 * A key in what somebody writes is asked about before it goes.
 * What a key looks like, and what
 * an agent is refused, are other tests (`shared-schema/test/secrets.test.ts`,
 * `server/test/secrets-in-text.test.ts`); here, the line under the field.
 */

/* Put together here, so no line of this file is a key to a scanner. */
const KEY = `ghp_${'aB3d'.repeat(9)}`
const SAYS = 'This looks like a key. Agents and everyone on the project will see it.'

async function as(page: Page, path: string, init?: { method?: string; body?: unknown }) {
  return page.evaluate(
    async ([p, m, b]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const r = await fetch(`/api${p}`, {
        method: m,
        headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(b === undefined ? {} : { body: JSON.stringify(b) }),
      })
      return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> }
    },
    [path, init?.method ?? 'GET', init?.body] as const,
  )
}

/** A task of its own on Website, open on the screen; and the project's room. */
async function aTask(page: Page, body?: unknown) {
  await login(page)
  const ws = new URL(page.url()).pathname.split('/')[1]!
  const projects = (await as(page, '/projects')).body.projects as { id: string; name: string; slug: string }[]
  const project = projects.find((p) => p.name === 'Website')!
  const title = `Keys ${Date.now()}`
  const made = await as(page, `/projects/${project.id}/tasks`, {
    method: 'POST',
    body: { title, ...(body ? { body } : {}) },
  })
  expect(made.status).toBe(201)
  const { id, number } = made.body as { id: string; number: number }
  return { ws, project, id, title, at: `/${ws}/${project.slug}/tasks/${number}` }
}

/** What the page posts to an address, counted: nothing may go before the answer. */
function posts(page: Page, to: RegExp) {
  const seen = { n: 0 }
  page.on('request', (r) => {
    if (r.method() === 'POST' && to.test(new URL(r.url()).pathname)) seen.n++
  })
  return seen
}

const line = (page: Page) => page.locator('[data-key-line]')

for (const [size, viewport] of [
  ['a desktop', { width: 1280, height: 800 }],
  ['a phone', { width: 390, height: 844 }],
] as const) {
  test.describe(size, () => {
    test.use(size === 'a phone' ? { viewport, hasTouch: true, isMobile: true } : { viewport })

    test('a comment with a key: nothing goes, Remove it cuts the key, Send anyway sends it', async ({ page }) => {
      const task = await aTask(page)
      const sent = posts(page, /^\/api\/tasks\/[^/]+\/comments$/)
      await page.goto(task.at)
      const field = page.getByTestId('new-comment')
      await expect(field).toBeVisible({ timeout: 30_000 })
      await field.fill(`use ${KEY} for now`)
      const was = (await field.boundingBox())!
      await field.press('Enter')
      await expect(line(page)).toBeVisible()
      await expect(line(page)).toContainText(SAYS)
      // The field stands where it stood, with everything in it.
      const is = (await field.boundingBox())!
      expect([is.x, is.y, is.height]).toEqual([was.x, was.y, was.height])
      await expect(field).toHaveValue(`use ${KEY} for now`)
      // Enter again is not an answer.
      await field.press('Enter')
      await expect(line(page)).toBeVisible()
      // Inside the screen, whichever its width.
      const box = (await line(page).boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
      expect(sent.n).toBe(0)

      await line(page).getByTestId('key-remove').click()
      await expect(line(page)).toHaveCount(0)
      await expect(field).toHaveValue('use for now')
      await expect(field).toBeFocused()
      expect(sent.n).toBe(0)

      await field.fill(`use ${KEY} for now`)
      await field.press('Enter')
      await line(page).getByTestId('key-go').click()
      await expect(line(page)).toHaveCount(0)
      await expect(page.locator('[data-comment]').filter({ hasText: KEY })).toHaveCount(1)
      await expect(field).toHaveValue('')
      expect(sent.n).toBe(1)

      // Another text is asked about again; one with no key is not.
      await field.pressSequentially(`${KEY}`)
      await field.press('Enter')
      await expect(line(page)).toBeVisible()
      await field.fill('sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08 is fine')
      await expect(line(page)).toHaveCount(0)
      await field.press('Enter')
      await expect(page.locator('[data-comment]').filter({ hasText: 'is fine' })).toHaveCount(1)
    })

    test('a message with a key: nothing goes, Remove it cuts the key, Send anyway sends it', async ({ page }) => {
      const task = await aTask(page)
      const rooms = (await as(page, '/conversations')).body.conversations as { id: string; project_id: string | null }[]
      const room = rooms.find((r) => r.project_id === task.project.id)!.id
      const sent = posts(page, /^\/api\/conversations\/[^/]+\/messages$/)
      await page.goto(`/${task.ws}/chat/${room}`)
      const composer = page.locator('[data-chat-composer]').first()
      const field = composer.locator('[data-message-field]')
      await expect(field).toBeVisible({ timeout: 30_000 })
      const stamp = `k${Date.now()}`
      await field.click()
      await page.keyboard.insertText(`${stamp} ${KEY} end`)
      const arrow = composer.getByTestId('send-message')
      const was = (await arrow.boundingBox())!
      await page.keyboard.press('Enter')
      await expect(line(page)).toBeVisible()
      await expect(line(page)).toContainText(SAYS)
      /* The arrow pressed is where it was: a second press is not a press on
         something else. On a phone the line is one row, and the box grows
         upwards from under it. */
      if (size === 'a desktop') expect((await arrow.boundingBox())!.y).toBeCloseTo(was.y, 0)
      const box = (await line(page).boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
      expect(sent.n).toBe(0)

      await line(page).getByTestId('key-remove').click()
      await expect(line(page)).toHaveCount(0)
      await expect(field).toHaveText(`${stamp} end`)
      await expect(field).toBeFocused()
      // The caret is where the key was: the next word goes there.
      await page.keyboard.insertText('+')
      await expect(field).toHaveText(new RegExp(`^${stamp} .*\\+`))
      expect(sent.n).toBe(0)

      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.insertText(`${stamp} ${KEY}`)
      await page.keyboard.press('Enter')
      await line(page).getByTestId('key-go').click()
      await expect(line(page)).toHaveCount(0)
      await expect(page.locator('[data-message]').filter({ hasText: `${stamp} ${KEY}` })).toHaveCount(1, { timeout: 15_000 })
      await expect(field).toHaveText('')
      expect(sent.n).toBe(1)
    })
  })
}

test('a comment being changed asks about a key put into it, and not about one it had', async ({ page }) => {
  const task = await aTask(page)
  const made = await as(page, `/tasks/${task.id}/comments`, {
    method: 'POST',
    body: { body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: `had ${KEY}` }] }] } },
  })
  expect(made.status).toBe(201)
  await page.goto(task.at)
  const said = page.locator('[data-comment]').filter({ hasText: 'had ' })
  await expect(said).toBeVisible({ timeout: 30_000 })
  const edit = async () => {
    await said.hover()
    await said.getByTestId('comment-menu').click()
    await page.getByTestId('edit-comment').click()
  }
  const field = page.getByTestId('edit-comment-field')
  await edit()
  await field.fill(`still had ${KEY}`)
  await field.press('Enter')
  await expect(field).toHaveCount(0)
  await expect(page.locator('[data-comment]').filter({ hasText: `still had ${KEY}` })).toBeVisible()

  await edit()
  const other = `sk_live_${'9xYz'.repeat(6)}`
  await field.fill(`still had ${KEY} ${other}`)
  await field.press('Enter')
  await expect(line(page)).toBeVisible()
  await line(page).getByTestId('key-remove').click()
  // The new one alone is cut.
  await expect(field).toHaveValue(`still had ${KEY} `)
})

test('a new task asks before it is made, and its description says so for as long as the key is in it', async ({ page }) => {
  const task = await aTask(page)
  const sent = posts(page, /^\/api\/projects\/[^/]+\/tasks$/)
  await page.goto(task.at.replace(/\/\d+$/, ''))
  await page.locator('[data-open-task]').first().waitFor({ timeout: 30_000 })
  await page.keyboard.press('c')
  const title = page.getByTestId('new-title')
  await title.fill(`Rotate ${Date.now()}`)
  await page.getByTestId('new-task-body').click()
  await page.keyboard.insertText(`the key ${KEY} here`)
  await page.getByTestId('make').click()
  await expect(line(page)).toBeVisible()
  expect(sent.n).toBe(0)
  await line(page).getByTestId('key-go').click()
  await expect.poll(() => sent.n).toBe(1)

  // Opened where it was made, its description has the line, and saves as it is typed.
  const body = page.getByTestId('task-body')
  await expect(body).toContainText(KEY, { timeout: 15_000 })
  await expect(line(page)).toContainText(SAYS)
  await expect(line(page).getByTestId('key-go')).toHaveText('Keep it')
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && /\/api\/tasks\/[^/]+$/.test(r.url()))
  await line(page).getByTestId('key-remove').click()
  await expect(line(page)).toHaveCount(0)
  await expect(body).toContainText('the key here')
  await saved
  await page.reload()
  await expect(page.getByTestId('task-body')).toContainText('the key here', { timeout: 30_000 })
  await expect(line(page)).toHaveCount(0)
})

/* Read twice as it opens: ahead, from the pointer over its row, and by its
   screen. The first can land last, after the key was taken out and saved,
   with the description as it was, and put the key back on the screen. */
test('a description a key was taken out of stays so when the read made ahead of opening it lands late', async ({ page }) => {
  const task = await aTask(page, {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: `the key ${KEY} here` }] }],
  })
  let ahead: (() => Promise<void>) | null = null
  await page.route(`**/api/tasks/${task.id}`, async (r) => {
    if (r.request().method() !== 'GET' || ahead) return r.continue()
    const was = await r.fetch()
    ahead = () => r.fulfill({ response: was })
  })
  await page.goto(task.at.replace(/\/\d+$/, ''))
  const row = page.locator('[data-open-task]').filter({ hasText: task.title }).first()
  await row.hover({ timeout: 30_000 })
  await expect.poll(() => ahead !== null).toBe(true)
  await row.click()

  const body = page.getByTestId('task-body')
  await expect(body).toContainText(KEY, { timeout: 15_000 })
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().endsWith(`/api/tasks/${task.id}`))
  await line(page).getByTestId('key-remove').click()
  await saved
  await ahead!()
  await page.waitForTimeout(500)
  await expect(body).toHaveText('the key here')
  await expect(line(page)).toHaveCount(0)
})
