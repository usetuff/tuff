import { expect, test } from '@playwright/test'
import { login } from './helpers.js'

/*
 * A channel wears an icon, as a project does.
 * It has one before anybody chooses; one chosen in
 * the channel's settings is worn in the column, in the room's head, in the
 * palette and after a reload; and choosing moves nothing beside it.
 */
test('a channel has an icon in place of the hash, and another is chosen from its settings', async ({ page }) => {
  await login(page)
  const name = `mark-${String(Date.now()).slice(-7)}`
  const id = await page.evaluate(async (name) => {
    const session = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const r = await fetch('/api/conversations/channels', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ name }),
    })
    return ((await r.json()) as { id: string }).id
  }, name)
  await page.goto(`${new URL(page.url()).origin}/${new URL(page.url()).pathname.split('/')[1]}/chat/${id}`)

  /* Its own from the first: something is drawn, and no `#`. */
  const title = page.locator('[data-room-title]')
  await expect(title).toHaveText(name, { timeout: 30_000 })
  await expect(title.locator('[data-mark]')).toBeVisible()
  const shown = await title.locator('[data-mark]').getAttribute('data-mark')
  expect(shown).not.toBe('hash')

  /* The row in the column, behind "n more" when the seed has many rooms. */
  const row = page.locator('aside [data-room]').filter({ hasText: name })
  await expect(page.locator('aside [data-room]').first()).toBeVisible({ timeout: 15_000 })
  if (!(await row.count())) await page.getByTestId('more-rooms').click()
  await expect(row.locator('[data-mark]')).toHaveAttribute('data-mark', shown!)

  /* Chosen: the rails open from the mark, and every place wears it. */
  await page.getByTestId('room-settings').click()
  const toggle = page.getByTestId('room-mark-toggle')
  await toggle.click()
  const pick = shown === 'rocket' ? 'star' : 'rocket'
  await page.locator(`[data-room-settings] [data-mark-pick="${pick}"]`).click()
  await expect(toggle.locator('[data-mark]')).toHaveAttribute('data-mark', pick)
  await page.locator('[data-room-settings] [data-tint-pick="3"]').click()
  await expect(page.locator('[data-room-tints]')).toHaveAttribute('data-room-tints', '3')
  await expect(row.locator('[data-mark]')).toHaveAttribute('data-mark', pick, { timeout: 15_000 })
  await expect(title.locator('[data-mark]')).toHaveAttribute('data-mark', pick)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/channel-mark-settings.png` })
  await page.keyboard.press('Escape')

  /* And after a reload, from the server. */
  await page.reload()
  await expect(title.locator('[data-mark]')).toHaveAttribute('data-mark', pick, { timeout: 30_000 })
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('dialog').getByRole('textbox').or(page.locator('[data-palette] input')).first().fill(name)
  const found = page.locator('[role="option"], [data-palette-row], [data-row]').filter({ hasText: name }).locator('[data-mark]')
  await expect(found.first()).toHaveAttribute('data-mark', pick, { timeout: 15_000 })
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/channel-mark-palette.png` })
})
