import { test, expect, type Page } from '@playwright/test'
import { login } from './helpers.js'

/*
 * A room opened on a day from its day's line.
 * The windows themselves, a day nine days back and the page after
 * it, are asked of the server in `server/test/jump-to-date.test.ts` and
 * timed in `pnpm load`; the seed's rooms were all said today, so this is the
 * press: the menu, the room on the day's first message with the address
 * its own, reading forward, Jump to recent, and back.
 */

async function asMe<T>(page: Page, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  return page.evaluate(
    async ([p, i]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
      const r = await fetch(`/api${p}`, {
        method: i.method ?? 'GET',
        headers: { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` },
        ...(i.body !== undefined ? { body: JSON.stringify(i.body) } : {}),
      })
      return (await r.json()) as unknown
    },
    [path, init] as const,
  ) as Promise<T>
}

const said = (text: string) => ({ body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] } })

test('a day’s line opens the room on that day’s first message, reads forward, and comes back', async ({ page }) => {
  test.setTimeout(120_000)
  await login(page)
  await page.locator('aside [data-project]').first().waitFor({ timeout: 30_000 })
  const ws = new URL(page.url()).pathname.split('/')[1]!
  /* A channel of its own, with more said today than one page holds. */
  const stamp = Date.now()
  const { id: room } = await asMe<{ id: string }>(page, '/conversations/channels', {
    method: 'POST',
    body: { name: `days-${stamp % 100000}` },
  })
  expect(room).toBeTruthy()
  for (let i = 1; i <= 64; i++) await asMe(page, `/conversations/${room}/messages`, { method: 'POST', body: said(`Line ${i} of ${stamp}`) })

  await page.goto(`/${ws}/chat/${room}`)
  const line = (i: number) => page.locator('[data-history] [data-message]').filter({ hasText: `Line ${i} of ${stamp}` })
  await expect(line(64)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('to-recent')).toHaveCount(0)

  /* Today's line, pressed: the menu. */
  const pill = page.locator('[data-history] [data-day-break]').first().getByTestId('day-jump')
  await pill.click()
  for (const id of ['day-today', 'day-yesterday', 'day-week-ago', 'day-month-ago', 'day-pick'])
    await expect(page.getByTestId(id)).toBeVisible()
  await page.getByTestId('day-today').click()

  /* The day's first message, at the top of the sheet with its line, and the address its own. */
  await expect(line(1)).toBeInViewport({ timeout: 15_000 })
  const first = await line(1).getAttribute('data-message-id')
  await expect(page).toHaveURL(new RegExp(`/chat/${room}/${first}$`))
  const sheet = await page.locator('[data-history]').boundingBox()
  const day = await page.locator('[data-history] [data-day-break]').first().boundingBox()
  expect(Math.abs(day!.y - sheet!.y)).toBeLessThan(24)
  /* Fifty after it: the newest are not loaded, and the room says how to get back. */
  await expect(page.getByTestId('to-recent')).toBeVisible()
  await expect(line(64)).toHaveCount(0)

  /* Read forward to the newest: the page after arrives under the reader. */
  await page.locator('[data-history]').evaluate((box) => (box.scrollTop = box.scrollHeight))
  await expect(line(64)).toHaveCount(1, { timeout: 15_000 })
  await expect(page.getByTestId('to-recent')).toHaveCount(0)

  /* Again, and Jump to recent this time. */
  await page.locator('[data-history]').evaluate((box) => (box.scrollTop = 0))
  await page.locator('[data-history] [data-day-break]').first().getByTestId('day-jump').click()
  await page.getByTestId('day-yesterday').click()
  /* Nothing was said yesterday: the next day that has something, today. */
  await expect(line(1)).toBeInViewport({ timeout: 15_000 })
  await expect(page.getByTestId('to-recent')).toBeVisible()
  await page.getByTestId('to-recent').click()
  await expect(line(64)).toBeInViewport({ timeout: 15_000 })
  await expect(page.getByTestId('to-recent')).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/chat/${room}$`))

  /* Back returns to the day, and back again to where the room was. */
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`/chat/${room}/${first}$`))
  await expect(line(1)).toBeInViewport({ timeout: 15_000 })
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`/chat/${room}$`))
  await expect(line(64)).toBeInViewport({ timeout: 15_000 })
  await expect(page.getByTestId('to-recent')).toHaveCount(0)
})

/* Pressed at the top of what is loaded, the line asks for the page before it
   too. That page arriving drew the line anew over its own first message, and
   the menu on it shut under the hand — on a slow connection, or a busy
   machine, before anything in it could be pressed. */
test('the day’s menu stays open while older messages of that day arrive above it', async ({ page }) => {
  test.setTimeout(45_000)
  await login(page)
  await page.locator('aside [data-project]').first().waitFor({ timeout: 30_000 })
  const ws = new URL(page.url()).pathname.split('/')[1]!
  const stamp = Date.now()
  const { id: room } = await asMe<{ id: string }>(page, '/conversations/channels', {
    method: 'POST',
    body: { name: `late-${stamp % 100000}` },
  })
  for (let i = 1; i <= 64; i++) await asMe(page, `/conversations/${room}/messages`, { method: 'POST', body: said(`Line ${i} of ${stamp}`) })

  /* The page of older ones, held until the menu is open. */
  let asked = false
  let letGo = () => {}
  const held = new Promise<void>((r) => (letGo = r))
  await page.route(
    (u) => u.pathname.endsWith(`/conversations/${room}/messages`) && u.searchParams.has('cursor'),
    async (r) => {
      asked = true
      await held
      await r.continue()
    },
  )
  await page.goto(`/${ws}/chat/${room}`)
  const line = (i: number) => page.locator('[data-history] [data-message]').filter({ hasText: `Line ${i} of ${stamp}` })
  await expect(line(64)).toBeVisible({ timeout: 30_000 })
  /* Scrolled till the room has settled enough to hear it. */
  await expect(async () => {
    await page.locator('[data-history]').evaluate((box) => {
      box.scrollTop = 40
      box.scrollTop = 0
      box.dispatchEvent(new Event('scroll'))
    })
    expect(asked).toBe(true)
  }).toPass({ timeout: 15_000 })
  await expect(line(1)).toHaveCount(0)
  await page.locator('[data-history] [data-day-break]').first().getByTestId('day-jump').click()
  await expect(page.getByTestId('day-today')).toBeVisible()

  letGo()
  await expect(line(1)).toHaveCount(1, { timeout: 15_000 })
  await expect(page.locator('[data-history] [data-day-break]')).toHaveCount(1)
  await expect(page.getByTestId('day-today')).toBeVisible()

  /* The line went up out of the room with the page that came above it, or
     down: the month opens where the menu stood, all of it in the window. */
  await page.locator('[data-history]').evaluate((box) => (box.scrollTop = box.scrollHeight))
  await page.getByTestId('day-pick').click()
  const month = page.locator('[data-due-menu]')
  await expect(month).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(month).toHaveCount(0)
})

/* Two rooms have the same days: a menu open on a day in one is not a menu on
   the same day in the other. */
test('a day’s menu does not follow somebody into another room', async ({ page }) => {
  await login(page)
  await page.locator('aside [data-project]').first().waitFor({ timeout: 30_000 })
  const ws = new URL(page.url()).pathname.split('/')[1]!
  const stamp = Date.now()
  const rooms: string[] = []
  for (const n of ['one', 'two']) {
    const { id } = await asMe<{ id: string }>(page, '/conversations/channels', { method: 'POST', body: { name: `${n}-${stamp % 100000}` } })
    await asMe(page, `/conversations/${id}/messages`, { method: 'POST', body: said(`Said in ${n} ${stamp}`) })
    rooms.push(id)
  }
  await page.goto(`/${ws}/chat/${rooms[0]}`)
  await expect(page.locator('[data-history]').getByText(`Said in one ${stamp}`)).toBeVisible({ timeout: 15_000 })
  await page.locator(`aside [data-room][data-order="${rooms[1]}"]`).click()
  await expect(page.locator('[data-history]').getByText(`Said in two ${stamp}`)).toBeVisible({ timeout: 15_000 })
  await page.locator('[data-history] [data-day-break]').first().getByTestId('day-jump').click()
  await expect(page.getByTestId('day-today')).toBeVisible()
  await page.goBack()
  await expect(page.locator('[data-history]').getByText(`Said in one ${stamp}`)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('day-today')).toHaveCount(0)
})
