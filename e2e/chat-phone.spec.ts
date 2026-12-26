import { expect, type Page, test } from '@playwright/test'
import { login } from './helpers'

/*
 * The line to write on in a room on a phone — `docs/specs/chat-composer.md`,
 * "On a phone". One row, on the keys: on an installed iPhone the
 * home indicator's height stayed under it with the keyboard up, and the
 * tools took a second row. A short touch screen with the line focused is the
 * keyboard up, as the app reads it.
 */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 480 } })

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` })
}

/** A project's room, on a phone with a home indicator. */
async function openRoom(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as never, { insets: { bottom: 34, bottomMax: 34 } } as never)
  await login(page)
  const ws = new URL(page.url()).pathname.split('/')[1]
  const room = await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const r = await fetch('/api/conversations', { headers: { 'x-api-version': '1', authorization: `Bearer ${s.access_token}` } })
    const { conversations } = (await r.json()) as { conversations: { id: string; project_id: string | null }[] }
    return conversations.find((c) => c.project_id)!.id
  })
  await page.goto(`/${ws}/chat/${room}`)
  const line = page.locator('[data-chat-composer]').first()
  await expect(line).toBeVisible({ timeout: 30_000 })
  return { line, field: line.locator('[data-message-field]') }
}

/** How far the line's foot is from the foot of what can be seen. */
const gap = (page: Page) =>
  page
    .locator('[data-chat-composer]')
    .first()
    .evaluate((el) => Math.round(window.visualViewport!.height - el.getBoundingClientRect().bottom))

test('the line is one row on the keys, over the home indicator when they are away', async ({ page }) => {
  const { line, field } = await openRoom(page)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await expect(page.locator('html')).not.toHaveAttribute('data-keyboard', '')
  await expect.poll(() => gap(page)).toBeGreaterThanOrEqual(34)

  await field.tap()
  await expect(page.locator('html')).toHaveAttribute('data-keyboard', '')
  await expect.poll(() => gap(page)).toBe(8)
  await expect.poll(async () => (await line.boundingBox())!.height).toBe(48)

  // The plus, the words and the arrow, side by side.
  const at = async (id: string) => (await line.getByTestId(id).boundingBox())!
  const words = (await field.boundingBox())!
  expect((await at('chat-plus')).x + (await at('chat-plus')).width).toBeLessThanOrEqual(words.x)
  expect((await at('send-message')).x).toBeGreaterThanOrEqual(words.x + words.width)
  await shot(page, 'chat-phone-line')

  // More lines grow it upwards: its foot stays on the keys.
  const foot = await gap(page)
  for (const n of [1, 2, 3]) {
    await page.keyboard.type(`Line ${n}`)
    if (n < 3) await page.keyboard.press('Shift+Enter')
  }
  await expect.poll(async () => (await line.boundingBox())!.height).toBeGreaterThan(80)
  expect(await gap(page)).toBe(foot)
  await shot(page, 'chat-phone-lines')

  // Pressed, the arrow sends, and the line is one row again.
  await line.getByTestId('send-message').tap()
  await expect(page.locator('[data-history] [data-message]').filter({ hasText: 'Line 1' }).last()).toBeVisible({ timeout: 15_000 })
  await expect.poll(async () => (await line.boundingBox())!.height).toBe(48)
})

test('the plus holds the other tools, and the hand stays in the line', async ({ page }) => {
  const { line, field } = await openRoom(page)
  await field.tap()
  const plus = line.getByTestId('chat-plus')
  await plus.tap()
  const row = (k: string) => page.getByTestId(`chat-plus-${k}`)
  for (const k of ['attach', 'type', 'emoji', 'at', 'tasks', 'doc', 'later']) await expect(row(k)).toBeVisible()
  await expect(row('later')).toBeDisabled()
  await expect(field).toBeFocused()
  await shot(page, 'chat-phone-plus')

  // The menu is wholly over the line.
  const menu = (await page.locator('[data-popover]').boundingBox())!
  expect(menu.y).toBeGreaterThanOrEqual(0)
  expect(menu.y + menu.height).toBeLessThanOrEqual((await line.boundingBox())!.y)

  await row('at').tap()
  await expect(page.locator('[data-mention-list]')).toBeVisible()
  await expect(field).toBeFocused()
  await page.keyboard.press('Backspace')

  await plus.tap()
  await row('type').tap()
  await expect(line.locator('[data-chat-marks]')).toBeVisible()
  await plus.tap()
  await row('type').tap()
  await expect(line.locator('[data-chat-marks]')).toHaveCount(0)

  // The emoji, in the menu's place, and into the line.
  await plus.tap()
  await row('emoji').tap()
  const picker = page.getByRole('dialog', { name: 'Emoji' })
  await expect(picker).toBeVisible()
  await shot(page, 'chat-phone-emoji')
  await picker.locator('button[data-emoji]').first().tap()
  await expect(picker).toHaveCount(0)
  await expect(field).toBeFocused()
  await expect(field).not.toHaveText('')

  // A file, through the field the menu left behind.
  const chooser = page.waitForEvent('filechooser')
  await plus.tap()
  await row('attach').tap()
  await (await chooser).setFiles({ name: 'phone.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(line.locator('[data-attached] [data-holding]')).toHaveCount(1, { timeout: 20_000 })
  await shot(page, 'chat-phone-file')
})

test('the arrow held schedules and sends nothing', async ({ page }) => {
  const { line, field } = await openRoom(page)
  await field.tap()
  const words = `Held ${Date.now()}`
  await page.keyboard.type(words)
  await line.getByTestId('send-message').click({ delay: 700 })
  const menu = page.locator('[data-schedule-menu]')
  await expect(menu).toBeVisible()
  await shot(page, 'chat-phone-held')
  expect((await menu.boundingBox())!.y).toBeGreaterThanOrEqual(0)
  await expect(page.locator('[data-history] [data-message]').filter({ hasText: words })).toHaveCount(0)
  const saved = page.waitForResponse((r) => r.url().endsWith('/scheduled-messages') && r.request().method() === 'POST')
  await menu.locator('[data-remind-pick="tomorrow"]').click()
  expect((await saved).ok()).toBe(true)
  const kept = page.locator('[data-scheduled-over-line] [data-scheduled-row]').filter({ hasText: words })
  await expect(kept).toBeVisible()
  await kept.getByTestId('scheduled-delete').click()
  await expect(kept).toHaveCount(0)

  // And the row behind the plus is the same menu.
  await field.tap()
  await page.keyboard.type('later')
  await line.getByTestId('chat-plus').tap()
  await page.getByTestId('chat-plus-later').tap()
  await expect(menu).toBeVisible()
})

test("a thread's line stands on the keys the same way", async ({ page }) => {
  const { line, field } = await openRoom(page)
  await field.tap()
  const words = `Phone root ${Date.now()}`
  await page.keyboard.type(words)
  await line.getByTestId('send-message').tap()
  const said = page.locator('[data-history] [data-message]').filter({ hasText: words })
  await expect(said).toBeVisible({ timeout: 15_000 })
  /* The way a phone opens a thread: the message held, and its sheet. */
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await expect(page.locator('html')).not.toHaveAttribute('data-keyboard', '')
  await page.waitForTimeout(400)
  /* The keys gone, the last message is still over the line and not under it. */
  const under = () =>
    said.evaluate((el) => Math.round(el.getBoundingClientRect().bottom - el.closest('[data-history]')!.getBoundingClientRect().bottom))
  await expect.poll(under).toBeLessThanOrEqual(0)
  const at = (await said.locator('[data-message-body]').boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const touch = [{ x: Math.round(at.x + 20), y: Math.round(at.y + at.height / 2) }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch })
  await expect(page.locator('[data-message-sheet]')).toBeVisible()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(250)
  await page.locator('[data-message-sheet]').getByText('Reply in thread').tap()
  const thread = page.locator('[data-thread] [data-chat-composer]')
  await expect(thread).toBeVisible()
  await thread.locator('[data-message-field]').tap()
  await expect(thread.getByTestId('chat-plus')).toBeVisible()
  await expect.poll(async () => (await thread.boundingBox())!.height).toBe(48)
  await expect.poll(async () => Math.round(480 - (await thread.boundingBox())!.y - 48)).toBe(8)
  await shot(page, 'chat-phone-thread')
})

test("a project's Chat stands on the keys the same way", async ({ page }) => {
  await openRoom(page)
  const ws = new URL(page.url()).pathname.split('/')[1]
  const slug = await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const r = await fetch('/api/projects', { headers: { 'x-api-version': '1', authorization: `Bearer ${s.access_token}` } })
    return ((await r.json()) as { projects: { slug: string }[] }).projects[0]!.slug
  })
  await page.goto(`/${ws}/${slug}/messages`)
  const line = page.locator('[data-chat-composer]').first()
  await expect(line).toBeVisible({ timeout: 30_000 })
  await line.locator('[data-message-field]').tap()
  await expect(page.locator('html')).toHaveAttribute('data-keyboard', '')
  await shot(page, 'chat-phone-project')
  await expect.poll(() => gap(page)).toBe(8)
})
