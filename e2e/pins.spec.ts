import { test, expect, type Page } from '@playwright/test'
import { login } from './helpers.js'

/*
 * What is pinned. Where it stands and who
 * may is asked of the server in `server/test/pins.test.ts`; this is the
 * press: a card goes to the head of its column at once and is there after a
 * reload, a comment is read over the others, an announcement heads the list,
 * and each is let go the same way.
 */

async function asMe<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ([m, p, b]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const r = await fetch(`/api${p}`, {
        method: m,
        headers: { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` },
        ...(b !== undefined ? { body: JSON.stringify(b) } : {}),
      })
      return (await r.json()) as unknown
    },
    [method, path, body] as const,
  ) as Promise<T>
}

const words = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

test('a task, a comment and an announcement are pinned and let go', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/')
  const name = `Pins ${Date.now()}`
  const project = await asMe<{ id: string }>(page, 'POST', '/projects', { name })
  await asMe(page, 'POST', `/projects/${project.id}/tasks`, { title: 'First' })
  await asMe(page, 'POST', `/projects/${project.id}/tasks`, { title: 'Second' })
  const made = await asMe<{ id: string }>(page, 'POST', `/projects/${project.id}/tasks`, { title: 'Third' })
  await asMe(page, 'POST', `/tasks/${made.id}/comments`, { body: words('We keep the old address') })
  await asMe(page, 'POST', `/tasks/${made.id}/comments`, { body: words('Something later') })
  for (const title of ['Older news', 'Newer news']) await asMe(page, 'POST', `/projects/${project.id}/posts`, { title, body: words(title) })
  const { projects } = await asMe<{ projects: { id: string; slug: string }[] }>(page, 'GET', '/projects')
  await expect.poll(() => new URL(page.url()).pathname.length).toBeGreaterThan(1)
  const at = `${new URL(page.url()).pathname.split('/')[1]}/${projects.find((p) => p.id === project.id)!.slug}`

  await page.goto(`/${at}/tasks?view=board`)
  const titles = () => page.locator('[data-open-task]').allInnerTexts()
  await expect(page.locator('[data-open-task]')).toHaveCount(3)
  const before = await titles()
  const last = before.at(-1)!
  await page.locator('[data-open-task]', { hasText: last }).click({ button: 'right' })
  await page.getByTestId('task-pin').click()
  await expect.poll(async () => (await titles())[0]).toBe(last)
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/pins-board.png` })
  await page.waitForLoadState('networkidle')
  await page.reload()
  await expect.poll(async () => (await titles())[0]).toBe(last)
  if (process.env.SHOTS_DIR) {
    await page.goto(`/${at}/tasks?view=list`)
    await expect(page.locator('[data-open-task]').first()).toContainText(last)
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/pins-list.png` })
    await page.goto(`/${at}/tasks?view=board`)
  }
  await page.locator('[data-open-task]', { hasText: last }).click({ button: 'right' })
  await expect(page.getByTestId('task-pin')).toHaveText('Unpin')
  await page.getByTestId('task-pin').click()
  await page.locator('[data-open-task]', { hasText: last }).click({ button: 'right' })
  await expect(page.getByTestId('task-pin')).toHaveText('Pin to the top')
  await page.keyboard.press('Escape')

  await page.goto(`/${at}/tasks?view=board`)
  await page.locator('[data-open-task]', { hasText: 'Third' }).click()
  const said = page.locator('[data-comment]', { hasText: 'We keep the old address' }).first()
  await said.hover()
  await said.getByTestId('comment-menu').click()
  await page.getByTestId('pin-comment').click()
  const kept = page.locator('[data-pinned-comment]')
  await expect(kept).toContainText('We keep the old address')
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/pins-comment.png` })
  await page.waitForLoadState('networkidle')
  await page.reload()
  await expect(kept).toHaveCount(1)
  await kept.getByTestId('unpin-comment').click()
  await expect(kept).toHaveCount(0)

  await page.goto(`/${at}/posts`)
  const cards = page.locator('[data-post]')
  await expect(cards.first()).toContainText('Newer news')
  await cards.nth(1).hover()
  await cards.nth(1).getByTestId('pin-post').click()
  await expect(cards.first()).toContainText('Older news')
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/pins-posts.png` })
  await page.waitForLoadState('networkidle')
  await page.reload()
  await expect(cards.first()).toContainText('Older news')
  await cards.first().getByTestId('pin-post').click()
  await expect(cards.first()).toContainText('Newer news')
})

test('a message is pinned over its room, reached from there, and let go', async ({ page }) => {
  test.setTimeout(60_000)
  await login(page)
  await page.goto('/')
  await expect(page.getByTestId('nav-my')).toBeVisible()
  const stamp = Date.now()
  const project = await asMe<{ id: string; slug: string }>(page, 'POST', '/projects', { name: `Pins ${stamp}` })
  const ws = new URL(page.url()).pathname.split('/')[1]
  const rooms = await asMe<{ conversations: { id: string; project_id: string | null }[] }>(page, 'GET', '/conversations')
  const room = rooms.conversations.find((c) => c.project_id === project.id)!.id
  for (let i = 0; i < 70; i++)
    await asMe(page, 'POST', `/conversations/${room}/messages`, { body: words(i === 0 ? 'The key is in the drawer' : `Line ${i}`) })
  await page.goto(`/${ws}/${project.slug}/messages`)
  const last = page.locator('[data-message]').filter({ hasText: 'Line 69' })
  await expect(last).toBeInViewport()
  await expect(page.locator('[data-pinned-line]')).toHaveCount(0)

  /* Pinned from its own menu: the line comes, and the message stays where it was. */
  const before = (await last.boundingBox())!.y
  await last.hover()
  await last.getByRole('button', { name: 'More' }).click()
  await page.getByTestId('pin-message').click()
  await expect(page.getByTestId('pinned-messages')).toContainText('Line 69')
  expect(Math.abs((await last.boundingBox())!.y - before)).toBeLessThan(2)

  /* One far above what is loaded, and the line takes the room to it. */
  const found = await asMe<{ messages: { id: string }[] }>(page, 'GET', `/conversations/${room}/messages?q=drawer`)
  await asMe(page, 'PUT', `/messages/${found.messages[0]!.id}/pin`, { pinned: true })
  await page.reload()
  await expect(page.getByTestId('pinned-messages')).toContainText('The key is in the drawer')
  await page.getByTestId('pinned-messages').click()
  await expect(page.locator('[data-pinned-message]')).toHaveCount(2)
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/pinned-messages.png` })
  await page.locator('[data-pinned-message]').first().locator('[data-row]').click()
  await expect(page.locator('[data-message]').filter({ hasText: 'The key is in the drawer' })).toBeInViewport()

  await page.getByTestId('pinned-messages').click()
  await page.getByTestId('unpin-message').first().click()
  await page.getByTestId('unpin-message').first().click()
  await expect(page.locator('[data-pinned-line]')).toHaveCount(0)
  await page.reload()
  await expect(last).toBeInViewport()
  await expect(page.locator('[data-pinned-line]')).toHaveCount(0)
})
