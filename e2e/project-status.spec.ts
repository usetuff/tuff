import { test, expect } from '@playwright/test'
import { login } from './helpers.js'

/*
 * How a project is doing: chosen
 * in the window of a new announcement, read on its card, beside the project
 * in the list, and changed on the announcement.
 */
test('an announcement says how the project is doing, and the list of projects repeats it', async ({ page }) => {
  test.setTimeout(30_000)
  await login(page)
  await page.goto('/')
  const name = `Status ${Date.now()}`
  const { ws, slug } = await page.evaluate(async (name) => {
    const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const headers = { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` }
    const made = (await (await fetch('/api/projects', { method: 'POST', headers, body: JSON.stringify({ name }) })).json()) as {
      slug: string
    }
    return { slug: made.slug, ws: location.pathname.split('/')[1] }
  }, name)
  await expect.poll(() => new URL(page.url()).pathname.length).toBeGreaterThan(1)
  const at = `/${ws || new URL(page.url()).pathname.split('/')[1]}`

  await page.goto(`${at}/${slug}/posts`)
  await page.getByTestId('create-new-post').click()
  await page.getByTestId('new-title').fill('The supplier is late')
  await page.getByTestId('post-health').click()
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/status-menu.png` })
  await page.locator('[data-health-pick="at_risk"]').click()
  await expect(page.getByTestId('post-health')).toContainText('At risk')
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/status-new.png` })
  await page.getByTestId('make').click()
  const card = page.locator('[data-post]').first()
  await expect(card.locator('[data-health="at_risk"]')).toHaveText('At risk')
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/status-card.png` })

  await card.locator('[data-open-post]').click()
  await page.getByTestId('post-health').click()
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/status-post.png` })
  await page.locator('[data-health-pick="off_track"]').click()
  await expect(page.getByTestId('post-health')).toContainText('Off track')
  await page.waitForLoadState('networkidle')

  await page.goto(`${at}/projects`)
  const row = page.locator('[data-project-row]', { hasText: name })
  await expect(row.locator('[data-health="off_track"]')).toContainText('Off track · ')
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/status-projects.png` })
})
