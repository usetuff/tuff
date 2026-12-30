import { test, expect } from '@playwright/test'
import { drawnWhole, login } from './helpers.js'
import { asks, somebody, words } from './somebody.js'

/*
 * My threads in one list. Whose
 * threads and what is unread is `my-threads.test.ts`; this is the list, the
 * thread opened beside it, a new answer lifting one, and the way out of one.
 */

test('a thread is lifted by a new answer, answered beside the list, and unfollowed with a way back', async ({ page, browser }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/')
  await expect(page.getByTestId('nav-threads')).toBeVisible({ timeout: 30_000 })
  const n = Date.now()
  const rae = await somebody(page, browser, `Rae ${n}`)
  const room = (await asks<{ id: string }>(page, 'POST', '/api/conversations/channels', { name: `threads-${n}` })).id
  const say = async (text: string, parent?: string, who = page) =>
    (
      await asks<{ id: string }>(who, 'POST', `/api/conversations/${room}/messages`, {
        body: words(text),
        ...(parent ? { parent_id: parent } : {}),
      })
    ).id
  const first = await say(`First thing ${n}`)
  for (let i = 1; i <= 5; i++) await say(`Answer ${i} of ${n}`, first)
  const second = await say(`Second thing ${n}`)
  await say(`Only answer ${n}`, second)

  await page.getByTestId('nav-threads').click()
  await expect(page).toHaveURL(/\/chat\/threads$/)
  const cards = page.locator('[data-thread-card]')
  const one = page.locator(`[data-thread-card="${first}"]`)
  const two = page.locator(`[data-thread-card="${second}"]`)
  await expect(two).toBeVisible({ timeout: 15_000 })
  await expect(cards.first()).toHaveAttribute('data-thread-card', second)
  // The head and the last three; the two between are behind a line.
  await expect(one).toContainText(`First thing ${n}`)
  await expect(one).toContainText(`Answer 5 of ${n}`)
  await expect(one).not.toContainText(`Answer 2 of ${n}`)
  await expect(one.getByTestId('thread-more')).toHaveText('2 more replies')

  // An answer from somebody else lifts it, with nothing reloaded.
  await page.getByTestId('nav-threads').hover()
  await say(`Rae says ${n}`, first, rae)
  await expect(cards.first()).toHaveAttribute('data-thread-card', first, { timeout: 15_000 })
  await expect(one.locator('[data-thread-new]')).toHaveText('1 new')
  // On the screen for a second, it is read; the mark stays while the list does.
  const unread = async (id: string) =>
    (await asks<{ threads: { id: string; unread: number }[] }>(page, 'GET', '/api/threads')).threads.find((t) => t.id === id)?.unread
  await expect.poll(() => unread(first), { timeout: 15_000 }).toBe(0)
  await expect(one.locator('[data-thread-new]')).toBeVisible()

  // Under a hand the list does not move: the head says so instead.
  await one.hover()
  await say(`Rae again ${n}`, second, rae)
  await expect(page.getByTestId('threads-new')).toBeVisible({ timeout: 15_000 })
  await expect(cards.first()).toHaveAttribute('data-thread-card', first)
  await page.getByTestId('threads-new').click()
  await expect(cards.first()).toHaveAttribute('data-thread-card', second)

  // Opened beside, whole, and answered there.
  const heights = await drawnWhole(page, '[data-thread]', () => one.getByTestId('thread-reply').click())
  expect(heights).toHaveLength(1)
  const pane = page.locator('[data-thread]')
  await expect(pane).toContainText(`Answer 2 of ${n}`)
  await pane.getByLabel('Message').or(pane.getByLabel('Reply')).first().fill(`Said from the list ${n}`)
  await page.keyboard.press('Enter')
  await expect(pane).toContainText(`Said from the list ${n}`)
  await expect(page.locator(`[data-thread-card="${first}"]`)).toContainText(`Said from the list ${n}`, { timeout: 15_000 })

  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/desk.png` })
  // Out of the list, and back by the toast.
  await two.getByTestId('unfollow-thread').click()
  await expect(two).toHaveCount(0)
  await page.getByTestId('undo-delete').click()
  await expect(two).toBeVisible({ timeout: 15_000 })
  await two.getByTestId('unfollow-thread').click()
  await expect(two).toHaveCount(0)
  await page.waitForTimeout(500)
  await page.reload()
  await expect(one).toBeVisible({ timeout: 30_000 })
  await expect(two).toHaveCount(0)

  // Read from the list's head: the button and the counts go.
  await say(`Rae last ${n}`, first, rae)
  await expect(page.getByTestId('threads-read-all')).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('threads-read-all').click()
  await expect(page.getByTestId('threads-read-all')).toHaveCount(0)
  await expect.poll(() => unread(first), { timeout: 15_000 }).toBe(0)

  // The room's name leads to the message in its room.
  await one.locator('[data-thread-room]').click()
  await expect(page).toHaveURL(new RegExp(`/chat/${room}`))
  await expect(page.locator('[data-history]')).toContainText(`First thing ${n}`, { timeout: 15_000 })

  // Read there as well: a thread opened in its room, to its end, is not new here.
  await say(`Rae in the room ${n}`, first, rae)
  expect(await unread(first)).toBe(1)
  await page.locator(`[data-message-id="${first}"]`).getByTestId('open-thread').click()
  await expect(pane).toContainText(`Rae in the room ${n}`, { timeout: 15_000 })
  await expect.poll(() => unread(first), { timeout: 10_000 }).toBe(0)
  // And one that comes while it is open.
  await say(`Rae while open ${n}`, first, rae)
  await expect(pane).toContainText(`Rae while open ${n}`, { timeout: 15_000 })
  await expect.poll(() => unread(first), { timeout: 10_000 }).toBe(0)
  await rae.context().close()
})

test('on a phone the threads are at the head of the Chat tab, and one opens over the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  await expect(page.locator('[data-phone-tabs], nav').first()).toBeVisible({ timeout: 30_000 })
  await expect(page).toHaveURL(/:\d+\/[^/]+/)
  const n = Date.now()
  const ws = new URL(page.url()).pathname.split('/')[1]
  const room = (await asks<{ id: string }>(page, 'POST', '/api/conversations/channels', { name: `phone-${n}` })).id
  const head = (await asks<{ id: string }>(page, 'POST', `/api/conversations/${room}/messages`, { body: words(`On a phone ${n}`) })).id
  await asks(page, 'POST', `/api/conversations/${room}/messages`, { body: words(`Its answer ${n}`), parent_id: head })
  await page.goto(`/${ws}/chat`)
  await page.getByTestId('chats-threads').click()
  await expect(page).toHaveURL(/\/chat\/threads$/)
  const card = page.locator(`[data-thread-card="${head}"]`)
  await expect(card).toContainText(`Its answer ${n}`, { timeout: 15_000 })
  const wide = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(wide).toBeLessThanOrEqual(390)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-list.png` })
  await card.getByTestId('thread-reply').click()
  const pane = page.locator('[data-thread]')
  await expect(pane).toBeVisible()
  await expect(card).toBeHidden()
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-thread.png` })
  await pane.getByTestId('close-thread').click()
  await expect(card).toBeVisible()
})
