import { expect, type Page, test } from '@playwright/test'
import { login, openProject } from './helpers.js'

/*
 * A `chart` block is its table drawn:
 * in a document and read in a comment's place, broken it says what to change,
 * written in the preview it is drawn again, and it is saved as a picture.
 */

type Block = { type: string; attrs?: Record<string, unknown>; content?: { type: 'text'; text: string }[] }
const chart = (text: string): Block => ({ type: 'codeBlock', attrs: { language: 'chart' }, content: [{ type: 'text', text }] })
const para = (text: string): Block => ({ type: 'paragraph', content: [{ type: 'text', text }] })

const WEEKS =
  'stacked: Tasks finished by week\nWeek, Design, Code, Support\nWeek 48, 8, 14, 5\nWeek 49, 12, 11, 7\nWeek 50, 12, 20, 4\nWeek 51, 9, 25, 6'
const ALL = [
  WEEKS,
  'line: Signups a day\nDay\tFree\tPaid\nMon\t120\t14\nTue\t135\t18\nWed\t\t22\nThu\t160\t21\nFri\t171\t30',
  'row: Hours by project\nProject, Hours\nA new home page for the winter launch, 42\nPayments, 31\nHelp desk, 12.5',
  'bar: Balance\nMonth, Total\nOct, $1200\nNov, -$300\nDec, $2450',
  'area: Storage\nDay, Used\n1, 10%\n2, 14%\n3, 21%\n4, 22%',
  'pie: Where people came from\nFrom, People\nSearch, 420\nFriends, 260\nNewsletter, 130\nElsewhere, 55',
]

async function openDoc(page: Page, project: string, content: Block[]) {
  const name = `Chart ${Date.now()}`
  await page.evaluate(
    async ({ project, name, content }) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const headers = { 'x-api-version': '1', authorization: `Bearer ${s.access_token}`, 'content-type': 'application/json' }
      const { projects } = (await (await fetch('/api/projects', { headers })).json()) as { projects: { id: string; name: string }[] }
      const p = projects.find((x) => x.name === project)!
      await fetch(`/api/projects/${p.id}/files`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name, audience: 'project', body: { type: 'doc', content } }),
      })
    },
    { project, name, content },
  )
  await page.getByTestId('tool-files').click()
  await page.getByText(name, { exact: true }).first().click()
  await expect(page.locator('.code-block').first()).toBeVisible()
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage: false })
}

test('a chart is drawn from its table, changed in the preview and saved as a picture', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => asked.push(r.url()))
  await page.setViewportSize({ width: 1280, height: 1400 })
  await login(page)
  await openProject(page, 'Website')
  await openDoc(page, 'Website', [para('Our week.'), ...ALL.slice(0, 3).map(chart), para('After.')])
  const pictures = page.locator('[data-diagram-picture]')
  await expect(pictures).toHaveCount(3)
  await expect(page.getByAltText('Tasks finished by week')).toBeVisible()
  await shot(page, 'charts')
  /* Our own hand drew it: nothing of Mermaid's was fetched. */
  expect(asked.filter((u) => u.includes('/assets/later/'))).toEqual([])

  const block = page.locator('.code-block').first()
  await block.hover()
  const saved = page.waitForEvent('download')
  await block.locator('[data-diagram-tool="save"]').click()
  expect((await saved).suggestedFilename()).toBe('Tasks finished by week.png')
  if (process.env.SHOTS_DIR) await (await saved).saveAs(`${process.env.SHOTS_DIR}/chart-saved.png`)

  await block.locator('[data-diagram-tool="expand"]').click()
  const preview = page.locator('[data-diagram-preview]')
  await preview.locator('textarea').fill('bar: Renamed\nWeek, Done\nWeek 1, soon')
  await expect(preview.locator('[data-preview-status]')).toContainText('“soon” isn’t a number.')
  await expect(preview.getByAltText('Diagram')).toBeVisible()
  await preview.locator('textarea').fill('bar: Renamed\nWeek, Done\nWeek 1, 7')
  await expect(preview.locator('[data-preview-status]')).toHaveText('No errors')
  await shot(page, 'chart-preview')
  await page.keyboard.press('Escape')
  await expect(page.getByAltText('Renamed')).toBeVisible()
})

test('the other kinds, at night, and what is no chart', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1500 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await login(page)
  await openProject(page, 'Website')
  await openDoc(page, 'Website', [...ALL.slice(3).map(chart), chart('lines: x\na, b\nc, 1')])
  await expect(page.locator('[data-diagram-picture]')).toHaveCount(3)
  await expect(page.locator('[data-diagram-error]')).toHaveText(
    'Couldn’t draw this diagram. Start with bar, stacked, row, line, area or pie.',
  )
  await shot(page, 'charts-dark')
})

test('on a phone a chart is drawn for the phone', async ({ page }) => {
  await login(page)
  await openProject(page, 'Website')
  await openDoc(page, 'Website', [chart(WEEKS), chart(ALL[2]!), chart(ALL[5]!)])
  await page.setViewportSize({ width: 390, height: 1100 })
  await page.reload()
  const first = page.locator('[data-diagram-picture]').first()
  await expect(first).toBeVisible()
  expect(await first.getAttribute('width')).toBe('320')
  /* At its own size, so twelve pixels of a word are twelve. */
  expect(await first.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(290)
  await shot(page, 'charts-phone')
})
