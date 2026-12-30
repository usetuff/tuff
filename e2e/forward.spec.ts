import { test, expect } from '@playwright/test'
import { drawnWhole, login } from './helpers.js'
import { asks, somebody, words } from './somebody.js'

/*
 * A message forwarded. Who may, and what
 * a reader outside the first room is not told, is `forward.test.ts`; this is
 * the window, the warning before it goes, and the message at both ends.
 */

test('a message from a closed channel goes to another, with a warning first and a way back after', async ({ page, browser }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/')
  await expect(page.getByTestId('nav-threads')).toBeVisible({ timeout: 30_000 })
  const n = Date.now()
  const rae = await somebody(page, browser, `Rae ${n}`)
  const raeId = (await asks<{ actor: { id: string } }>(rae, 'GET', '/api/me')).actor.id
  const me = (await asks<{ actor: { id: string; name: string } }>(page, 'GET', '/api/me')).actor
  const closed = (await asks<{ id: string }>(page, 'POST', '/api/conversations/channels', { name: `closed-${n}`, member_ids: [me.id] })).id
  const open = (await asks<{ id: string }>(page, 'POST', '/api/conversations/channels', { name: `open-${n}`, member_ids: [me.id, raeId] }))
    .id
  const said = `The price is forty ${n}`
  const id = (await asks<{ id: string }>(page, 'POST', `/api/conversations/${closed}/messages`, { body: words(said) })).id

  await page.reload()
  await page.locator('aside').getByText(`closed-${n}`).first().click()
  const row = page.locator(`[data-message-id="${id}"]`)
  await expect(row).toBeVisible({ timeout: 20_000 })
  await row.hover()
  await row.getByTestId('message-menu').click()
  const heights = await drawnWhole(page, '[data-testid="forward-window"]', () => page.getByTestId('forward-message').click())
  expect(heights).toHaveLength(1)
  const box = page.getByTestId('forward-window')
  await expect(box.getByTestId('forward-preview')).toContainText(said)
  await expect(box.getByTestId('forward-warning')).not.toBeEmpty()
  await expect(box.getByTestId('forward-send')).toBeDisabled()

  // Found by name, chosen with the keys, and who will read it said — the window still one height.
  const tall = (await box.boundingBox())!.height
  await box.getByTestId('forward-find').fill(`open-${n}`)
  await page.keyboard.press('Enter')
  await expect(box.locator(`[data-forward-to="${open}"]`)).toHaveAttribute('aria-selected', 'true')
  await expect(box.getByTestId('forward-warning')).toHaveText(`Everyone in #open-${n} will be able to read this message.`)
  await box.getByTestId('forward-note').fill(`For you ${n}`)
  expect((await box.boundingBox())!.height).toBe(tall)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/forward-window.png` })
  await box.getByTestId('forward-send').click()
  await expect(box).toHaveCount(0)
  await expect(page.locator('[data-undo-toast]')).toContainText(`#open-${n}`)

  // Whoever is in both rooms has the way to the original, and it opens there.
  await page.locator('aside').getByText(`open-${n}`).first().click()
  const mine = page.locator('[data-message]', { hasText: `For you ${n}` })
  await expect(mine.locator('[data-forwarded]')).toContainText(said, { timeout: 15_000 })
  await expect(mine.locator('[data-forwarded-author]')).toHaveText(me.name)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/forward-room.png` })

  // Rae is not in the first: the words, and nothing about where they are from.
  await rae.goto('/')
  await rae.locator('aside').getByText(`open-${n}`).first().click()
  const theirs = rae.locator('[data-message]', { hasText: `For you ${n}` })
  await expect(theirs.locator('[data-forwarded]')).toContainText(said, { timeout: 20_000 })
  await expect(theirs.locator('[data-forwarded-from]')).toHaveCount(0)
  await expect(rae.locator('body')).not.toContainText(`closed-${n}`)

  await mine.locator('[data-forwarded-from]').click()
  await expect(page).toHaveURL(new RegExp(`${closed}/${id}`))
  await expect(row).toBeVisible()

  // Sent to a person, and taken back by the toast.
  await row.hover()
  await row.getByTestId('message-menu').click()
  await page.getByTestId('forward-message').click()
  await box.getByTestId('forward-find').fill(`Rae ${n}`)
  await box.locator(`[data-forward-to="${raeId}"]`).click()
  await expect(box.getByTestId('forward-warning')).toContainText(`Rae ${n}`)
  // Its answer is lost on the way: pressed again, it is the same message.
  await page.route('**/forward', async (route) => {
    await route.fetch()
    await route.abort()
  })
  await box.getByTestId('forward-send').click()
  await expect(box.getByRole('alert')).not.toBeEmpty()
  await page.unroute('**/forward')
  await box.getByTestId('forward-send').click()
  await expect(page.locator('[data-undo-toast]')).toContainText(`Rae ${n}`)
  const dm = (await asks<{ id: string }>(page, 'POST', '/api/conversations/direct', { actor_ids: [raeId] })).id
  const left = async () =>
    (await asks<{ messages: { deleted?: boolean }[] }>(rae, 'GET', `/api/conversations/${dm}/messages`)).messages.filter((m) => !m.deleted)
      .length
  expect(await left()).toBe(1)
  await page.getByTestId('undo-delete').click()
  await expect.poll(left, { timeout: 10_000 }).toBe(0)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('the window fits, and its button is in reach', async ({ page }) => {
    test.setTimeout(60_000)
    await login(page)
    const n = Date.now()
    const me = (await asks<{ actor: { id: string } }>(page, 'GET', '/api/me')).actor
    const room = (await asks<{ id: string }>(page, 'POST', '/api/conversations/channels', { name: `phone-${n}`, member_ids: [me.id] })).id
    const id = (await asks<{ id: string }>(page, 'POST', `/api/conversations/${room}/messages`, { body: words(`Held ${n}`) })).id
    const ws = new URL(page.url()).pathname.split('/')[1]
    await page.goto(`/${ws}/chat/${room}`)
    const row = page.locator(`[data-message-id="${id}"]`)
    await expect(row).toBeVisible({ timeout: 20_000 })
    const at = (await row.locator('[data-message-body]').boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const point = { x: Math.round(at.x + 20), y: Math.round(at.y + at.height / 2) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await expect(page.locator('[data-message-sheet]')).toBeVisible()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(250)
    await page.getByTestId('forward-message').tap()
    const box = page.getByTestId('forward-window')
    await expect(box).toBeVisible()
    await page.waitForTimeout(400)
    const b = (await box.boundingBox())!
    expect(b.x).toBeGreaterThanOrEqual(0)
    expect(b.x + b.width).toBeLessThanOrEqual(390)
    await expect(box.getByTestId('forward-send')).toBeInViewport({ ratio: 1 })
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/forward-phone.png` })
  })
})
