import { expect, test } from '@playwright/test'
import { login } from './helpers.js'

/*
 * A channel wears an icon, as a project does.
 * It has one before anybody chooses; one chosen in
 * the channel's settings is worn in the column, in the room's head, in the
 * palette and after a reload; and choosing moves nothing beside it. A
 * project's channel wears the project's until one is chosen for it.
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

test('a project’s channel wears the project’s icon, follows it, and keeps one chosen for it', async ({ page }) => {
  await login(page)
  const name = `Wears ${String(Date.now()).slice(-7)}`
  const call = <T>(method: string, path: string, body?: unknown) =>
    page.evaluate(
      async ({ method, path, body }) => {
        const session = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
        const headers: Record<string, string> = { 'x-api-version': '1', authorization: `Bearer ${session.access_token}` }
        let sent: BodyInit | undefined
        if (body === 'a picture') {
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 64
          const g = canvas.getContext('2d')!
          g.fillStyle = '#d33'
          g.fillRect(0, 0, 64, 64)
          sent = new FormData()
          sent.append('file', await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png')), 'mark.png')
        } else if (body !== undefined) {
          headers['content-type'] = 'application/json'
          sent = JSON.stringify(body)
        }
        const r = await fetch(`/api${path}`, { method, headers, ...(sent ? { body: sent } : {}) })
        if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`)
        return r.json()
      },
      { method, path, body },
    ) as Promise<T>

  const project = (await call<{ id: string }>('POST', '/projects', { name, mark_icon: 'rocket', mark_tint: 3 })).id
  const rooms = (await call<{ conversations: { id: string; project_id: string | null }[] }>('GET', '/conversations')).conversations
  const room = rooms.find((r) => r.project_id === project)!.id
  await page.goto(`${new URL(page.url()).origin}/${new URL(page.url()).pathname.split('/')[1]}/chat/${room}`)

  /* The project's glyph in the project's colour, in the head and in the column. */
  const worn = page.locator('[data-room-title] [data-mark]')
  await expect(worn).toHaveAttribute('data-mark', 'rocket', { timeout: 30_000 })
  const own = page.locator('aside [data-project]').filter({ hasText: name }).locator('[data-mark]')
  const row = page.locator('aside [data-room]').filter({ hasText: name.toLowerCase().replace(' ', '-') })
  await expect(page.locator('aside [data-room]').first()).toBeVisible({ timeout: 15_000 })
  if (!(await row.count())) await page.getByTestId('more-rooms').click()
  await expect(row.locator('[data-mark]')).toHaveAttribute('data-mark', 'rocket')
  const colour = (l: typeof worn) => l.evaluate((el) => getComputedStyle(el).color)
  await expect(own).toHaveAttribute('data-mark', 'rocket')
  expect(await colour(worn)).toBe(await colour(own))
  expect(await colour(row.locator('[data-mark]'))).toBe(await colour(own))
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/channel-wears-project.png` })

  /* The project changes its own, and the channel goes with it: another
     glyph, then a picture. */
  await call('PATCH', `/projects/${project}`, { mark_icon: 'star' })
  await page.reload()
  await expect(worn).toHaveAttribute('data-mark', 'star', { timeout: 30_000 })
  await call('POST', `/projects/${project}/icon`, 'a picture')
  await page.reload()
  const picture = page.locator('[data-room-title] img')
  await expect(picture).toBeVisible({ timeout: 30_000 })
  await expect(row.locator('img')).toBeVisible()

  /* One chosen for the channel is the channel's, whatever the project wears. */
  await page.getByTestId('room-settings').click()
  await page.getByTestId('room-mark-toggle').click()
  await expect(page.locator('[data-room-icons]')).toHaveAttribute('data-room-icons', 'hashed')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/channel-wears-picture.png` })
  await page.locator('[data-room-settings] [data-mark-pick="bolt"]').click()
  await expect(worn).toHaveAttribute('data-mark', 'bolt', { timeout: 15_000 })
  await expect(row.locator('[data-mark]')).toHaveAttribute('data-mark', 'bolt')

  /* And Default is the project's again. */
  await page.locator('[data-room-settings] [data-mark-pick="hashed"]').click()
  await expect(picture).toBeVisible({ timeout: 15_000 })
  await expect(row.locator('img')).toBeVisible()
})
