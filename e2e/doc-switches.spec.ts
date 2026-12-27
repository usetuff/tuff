import { test, expect } from '@playwright/test'
import { add, login, openProject } from './helpers.js'

/**
 * A document read before a change and answered after it does not undo the
 * change on the screen — `docs/specs/reads-after-writes.md`.
 */
test('a read that was on its way when a document was shared leaves it shared, and the next press closes the link', async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000)
  await login(page)
  await openProject(page, 'Website')
  await page.getByTestId('tool-files').click()
  const name = `Switches ${Date.now()}`
  await add(page, 'new-document', name)
  await page.locator('[data-file]').filter({ hasText: name }).first().locator('[data-open-file]').click()
  await expect(page.getByTestId('file-name')).toHaveValue(name, { timeout: 15_000 })
  await expect(page.locator('[data-together]')).toBeVisible({ timeout: 15_000 })

  /* From here the document's reads are answered by the server at once and
     reach the page only when they are let go. */
  let letGo = () => {}
  const held = new Promise<void>((done) => {
    letGo = done
  })
  let waiting = 0
  let holding = true
  await page.route(/\/api\/files\/[0-9a-f-]{36}$/, async (route) => {
    if (route.request().method() !== 'GET' || !holding) return route.continue()
    const answer = await route.fetch()
    waiting++
    await held
    await route.fulfill({ response: answer })
  })

  await page.getByTestId('doc-access').click()
  await page.getByTestId('audience-project').click()
  const published = page.waitForResponse((r) => r.url().includes('/audience') && r.request().method() === 'PUT')
  await page.getByTestId('doc-access-save').click()
  expect((await published).status()).toBe(200)
  await expect.poll(() => waiting).toBeGreaterThan(0)

  await page.getByTestId('file-menu').click()
  const followed = await page.getByTestId('follow-file').getAttribute('aria-checked')
  const follows = page.waitForResponse((r) => r.url().includes('/subscription'))
  await page.getByTestId('follow-file').click()
  await follows
  const linked = page.waitForResponse((r) => r.url().endsWith('/public') && r.request().method() === 'PUT')
  await page.getByTestId('share-to-web').click()
  const { token } = (await (await linked).json()) as { token: string }
  await expect(page.getByTestId('share-to-web')).toHaveAttribute('aria-checked', 'true')

  /* The old answers land. */
  holding = false
  const again = page.waitForResponse((r) => /\/api\/files\/[0-9a-f-]{36}$/.test(r.url()) && r.request().method() === 'GET')
  letGo()
  await again
  await page.evaluate(() => new Promise((done) => setTimeout(done, 1000)))
  await expect(page.getByTestId('share-to-web')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('follow-file')).toHaveAttribute('aria-checked', followed === 'true' ? 'false' : 'true')

  /* Pressed again, it closes the link. */
  const closed = page.waitForResponse((r) => r.url().endsWith('/public') && r.request().method() === 'PUT')
  await page.getByTestId('share-to-web').click()
  expect(await (await closed).json()).toEqual({ token: null })
  const reader = await (await browser.newContext()).newPage()
  await reader.goto(`/d/${token}`)
  await expect(reader.locator('[data-public-doc]')).toContainText('This document isn’t shared', { timeout: 15_000 })
})

test('a document whose people could not be changed still says it is shared to the web', async ({ page }) => {
  test.setTimeout(60_000)
  await login(page)
  await openProject(page, 'Website')
  await page.getByTestId('tool-files').click()
  const name = `Narrowed ${Date.now()}`
  await add(page, 'new-document', name)
  await page.locator('[data-file]').filter({ hasText: name }).first().locator('[data-open-file]').click()
  await expect(page.locator('[data-together]')).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('doc-access').click()
  await page.getByTestId('audience-project').click()
  const published = page.waitForResponse((r) => r.url().includes('/audience') && r.request().method() === 'PUT')
  await page.getByTestId('doc-access-save').click()
  await published
  await page.getByTestId('file-menu').click()
  const linked = page.waitForResponse((r) => r.url().endsWith('/public') && r.request().method() === 'PUT')
  await page.getByTestId('share-to-web').click()
  await linked
  await expect(page.getByTestId('share-to-web')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')

  /* The change is refused, and nothing read after it is answered either. */
  let refused = 0
  await page.route(/\/api\/files\/[0-9a-f-]{36}(\/audience)?$/, (route) => {
    refused++
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"unknown"}}' })
  })
  await page.getByTestId('doc-access').click()
  await page.getByTestId('audience-chosen').click()
  await page.getByTestId('doc-access-save').click()
  await expect.poll(() => refused).toBeGreaterThan(1)
  await page.getByTestId('file-menu').click()
  await expect(page.getByTestId('share-to-web')).toHaveAttribute('aria-checked', 'true')
})
