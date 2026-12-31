import { expect, test, type Page } from '@playwright/test'
import { login } from './helpers.js'

/* From when a search asks — `docs/specs/palette.md`, "From when". */

async function call<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ([method, path, body]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
      const r = await fetch(`/api${path}`, {
        method,
        headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return (await r.json()) as T
    },
    [method, path, body] as const,
  ) as Promise<T>
}

async function aTask(page: Page) {
  const { projects } = await call<{ projects: { id: string }[] }>(page, 'GET', '/projects')
  const title = `Dated ${Date.now()}`
  await call(page, 'POST', `/projects/${projects[0]!.id}/tasks`, { title })
  return title
}

test('a stretch narrows what is found, a range of days too, and the calendar opens over the palette', async ({ page }) => {
  await login(page)
  const title = await aTask(page)
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByTestId('palette-input').fill(title)
  const hit = page.locator('[data-hit]').filter({ hasText: title })
  await expect(hit).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('filter-when').selectOption('week')
  await expect(hit).toBeVisible()

  /* The kinds and both menus are one line, and an answer chosen moves none of them. */
  const boxes = async () => {
    const all = []
    for (const id of ['filter-task', 'filter-project', 'filter-when']) all.push((await page.getByTestId(id).boundingBox())!)
    return all
  }
  const row = await boxes()
  expect(new Set(row.map((b) => Math.round(b.y))).size, 'one line').toBe(1)

  await page.getByTestId('filter-when').selectOption('custom')
  expect(await boxes()).toEqual(row)
  const from = page.getByTestId('filter-when-from')
  await expect(from).toHaveAttribute('data-date', /^\d{4}-\d{2}-\d{2}$/)
  await expect(hit).toBeVisible()
  await from.click()
  const calendar = page.getByRole('dialog').last()
  await expect(calendar).toBeVisible()
  await page.screenshot({ path: 'test-results/search-when.png' })
  await page.keyboard.press('Escape')
  await expect(calendar).toHaveCount(0)
  await expect(page.getByTestId('palette-input'), 'Escape shut the calendar and not the palette').toBeVisible()
  await page.getByTestId('filter-when').selectOption('any')
  await expect(from).toHaveCount(0)
  await expect(hit).toBeVisible()
})

test('a search with its days can be sent, and finds nothing outside them', async ({ page }) => {
  await login(page)
  const title = await aTask(page)
  /* Listened for before it is asked: an answer already in is never heard. */
  const answered = page.waitForResponse((r) => r.url().includes('/api/search') && r.url().includes('until='))
  await page.goto(`/search?q=${encodeURIComponent(title)}&from=2020-01-01&to=2020-02-01`)
  await expect(page.getByTestId('palette-input')).toHaveValue(title, { timeout: 15_000 })
  await expect(page.getByTestId('filter-when')).toHaveValue('custom')
  await expect(page.getByTestId('filter-when-to')).toHaveAttribute('data-date', '2020-02-01')
  await answered
  await expect(page.locator('[data-hit]')).toHaveCount(0)
  await page.getByTestId('filter-when').selectOption('any')
  await expect(page.locator('[data-hit]').filter({ hasText: title })).toBeVisible({ timeout: 15_000 })
})
