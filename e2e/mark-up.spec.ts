import { test, expect, type Page } from '@playwright/test'
import { login } from './helpers.js'

/*
 * A picture drawn over and sent back:
 * it goes to the line nearest to it, at its own size, and the picture that
 * was sent stays as it was.
 */
const picture = (page: Page) =>
  page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1200
    c.height = 800
    const g = c.getContext('2d')!
    g.fillStyle = '#dfe6ee'
    g.fillRect(0, 0, 1200, 800)
    g.fillStyle = '#2f6fed'
    g.fillRect(480, 340, 240, 80)
    return c.toDataURL('image/png').split(',')[1]!
  })

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const b = (await page.locator('[data-mark-up-sheet]').boundingBox())!
  await page.mouse.move(b.x + b.width * from[0], b.y + b.height * from[1])
  await page.mouse.down()
  await page.mouse.move(b.x + b.width * to[0], b.y + b.height * to[1], { steps: 6 })
  await page.mouse.up()
}

test('a picture in a room is marked and answered in the thread it is in, or in the room', async ({ page }) => {
  test.setTimeout(60_000)
  await login(page)
  await page.goto('/')
  await expect(page.getByTestId('nav-my')).toBeVisible()
  const stamp = Date.now()
  const made = await page.evaluate(async (name) => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const r = await fetch('/api/projects', {
      method: 'POST',
      headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    return (await r.json()) as { slug: string }
  }, `Marked ${stamp}`)
  const ws = new URL(page.url()).pathname.split('/')[1]
  await page.goto(`/${ws}/${made.slug}/messages`)
  const buffer = Buffer.from(await picture(page), 'base64')
  await page.locator('[data-attach-input]').first().setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer })
  await expect(page.locator('[data-holding]')).toHaveCount(1)
  await page.locator('[data-message-field]').click()
  await page.keyboard.press('Enter')
  const said = page.locator('[data-message]').first()
  await expect(said.locator('img[data-attachment]')).toBeVisible()

  /* Escape leaves the drawing and not the picture; ⌘Z takes a stroke back. */
  await said.locator('img[data-attachment]').click()
  await page.getByTestId('mark-up').click()
  await expect(page.getByTestId('mark-send')).toBeDisabled()
  await drag(page, [0.35, 0.35], [0.65, 0.6])
  await expect(page.locator('[data-stroke]')).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-stroke]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-mark-up]')).toHaveCount(0)
  await expect(page.locator('[data-lightbox]')).toBeVisible()

  await page.getByTestId('mark-up').click()
  await page.getByTestId('mark-box').click()
  await drag(page, [0.37, 0.38], [0.63, 0.57])
  await page.getByTestId('mark-arrow').click()
  await drag(page, [0.85, 0.85], [0.65, 0.6])
  await page.getByTestId('mark-pen').click()
  await drag(page, [0.1, 0.1], [0.3, 0.2])
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/mark-up.png` })
  await page.getByTestId('mark-send').click()
  await expect(page.locator('[data-lightbox]')).toHaveCount(0)
  await expect(page.locator('[data-holding]')).toHaveCount(1)
  await expect(page.locator('[data-message-field]')).toBeFocused()
  await page.keyboard.type('This button')
  await page.keyboard.press('Enter')
  const answer = page.locator('[data-message]').filter({ hasText: 'This button' })
  await expect(answer.locator('img[data-attachment]')).toHaveAttribute('alt', 'shot-marked.png')
  /* At its own size, with red in it — and the first one has none. */
  const red = (n: number) =>
    page
      .locator('[data-message]')
      .nth(n)
      .locator('img[data-attachment]')
      .evaluate(async (el) => {
        const i = el as HTMLImageElement
        await i.decode()
        const c = document.createElement('canvas')
        c.width = i.naturalWidth
        c.height = i.naturalHeight
        const g = c.getContext('2d')!
        g.drawImage(i, 0, 0)
        const d = g.getImageData(0, 0, c.width, c.height).data
        let n = 0
        for (let k = 0; k < d.length; k += 4) if (d[k]! > 200 && d[k + 1]! < 110 && d[k + 2]! < 110) n++
        return { shape: Math.round((c.width / c.height) * 100), n }
      })
  expect((await red(0)).n).toBe(0)
  const marked = await red(1)
  expect(marked.n).toBeGreaterThan(200)
  expect(marked.shape).toBe(150)

  /* With the thread open beside the room, its own picture is answered there. */
  await said.hover()
  await said.getByRole('button', { name: /reply/i }).first().click()
  const pane = page.locator('[data-thread]')
  await expect(pane).toBeVisible()
  await pane.locator('img[data-attachment]').first().click()
  await page.getByTestId('mark-up').click()
  await drag(page, [0.2, 0.2], [0.5, 0.5])
  await page.getByTestId('mark-send').click()
  await expect(pane.locator('[data-holding]')).toHaveCount(1)
})

test('a picture in Files has no line to answer on, and no Draw', async ({ page }) => {
  await login(page)
  await page.goto('/')
  await expect(page.getByTestId('nav-my')).toBeVisible()
  const ws = new URL(page.url()).pathname.split('/')[1]
  await page.goto(`/${ws}/website/files?type=images`)
  const buffer = Buffer.from(await picture(page), 'base64')
  const name = `plain-${Date.now()}.png`
  await page.getByTestId('upload').setInputFiles({ name, mimeType: 'image/png', buffer })
  await page.getByRole('button', { name }).first().click()
  await expect(page.locator('[data-lightbox]')).toBeVisible()
  await expect(page.getByTestId('save-picture')).toBeVisible()
  await expect(page.getByTestId('mark-up')).toHaveCount(0)
})
