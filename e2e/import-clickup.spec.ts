import { test, expect, type Request } from '@playwright/test'
import { login, openSettings } from './helpers.js'

/*
 * ClickUp's panel.
 *
 * The check's server cannot be made to talk to a ClickUp, and must not talk
 * to the real one: the three ClickUp doors are answered here, by
 * `page.route`, as `server/test/clickup.test.ts` proves the server answers
 * them against a stubbed ClickUp. What is under test is the screen: the
 * token before the button can be pressed, the lists under their folders
 * with a folder's tick choosing its lists, Who's who after Next, *Bring
 * attachments*, what is sent to start, and the token gone from the page
 * after.
 */
const TOKEN = 'pk_4242_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345'

test('an import from ClickUp asks for a token, lists by folder, says who is who, and starts with what was chosen', async ({ page }) => {
  await login(page)
  const sent: { path: string; body: Record<string, unknown> }[] = []
  let started = false
  await page.route(
    (u) => u.pathname.startsWith('/api/import/clickup'),
    async (r) => {
      const q: Request = r.request()
      const path = new URL(q.url()).pathname
      const body = JSON.parse(q.postData() ?? '{}') as Record<string, unknown>
      sent.push({ path, body })
      if (path === '/api/import/clickup/lists') {
        return r.fulfill({
          json: {
            teams: [
              { id: '901', key: '', name: 'Website', issues: 41, workspace: 'Acme', space: 'Engineering', folder: 'Product' },
              { id: '903', key: '', name: 'Bugs', issues: 7, workspace: 'Acme', space: 'Engineering', folder: 'Product' },
              { id: '902', key: '', name: 'Ops', issues: 0, workspace: 'Acme', space: 'Engineering', folder: null },
            ],
          },
        })
      }
      if (path === '/api/import/clickup/people') {
        return r.fulfill({
          json: {
            people: [
              { key: '1', name: 'Ana from ClickUp', email: 'ana@else.example', tasks: 12 },
              { key: '2', name: 'Ben from ClickUp', email: null, tasks: 3 },
            ],
            matched: {},
            several: true,
          },
        })
      }
      started = true
      return r.fulfill({ status: 202, json: { id: '9f000000-0000-4000-8000-000000000002' } })
    },
  )
  /* Started, the list answers it running: the panel gives way to its progress. */
  await page.route(
    (u) => u.pathname === '/api/import',
    (r) =>
      started && r.request().method() === 'GET'
        ? r.fulfill({
            json: {
              imports: [
                {
                  id: '9f000000-0000-4000-8000-000000000002',
                  source: 'clickup',
                  teams: [
                    { id: '901', key: '', name: 'Website', issues: 41 },
                    { id: '903', key: '', name: 'Bugs', issues: 7 },
                  ],
                  progress: {},
                  state: 'running',
                  error: null,
                  report: {},
                  options: { attachments: false },
                  mine: true,
                },
              ],
            },
          })
        : r.fallback(),
  )

  await openSettings(page, 'import')
  const section = page.getByTestId('import-from')
  await section.scrollIntoViewIfNeeded()
  await section.getByTestId('import-clickup').click()
  const find = section.getByTestId('import-find')
  await expect(find).toBeDisabled()
  await section.getByTestId('import-key').fill('pk_4242_short')
  await expect(find).toBeDisabled()
  await section.getByTestId('import-key').fill(TOKEN)
  await expect(find).toBeEnabled()
  await find.click()

  // Under their folder; nothing chosen until somebody chooses, and nothing about people until Next.
  await expect(section.getByText('Engineering › Product')).toBeVisible()
  await expect(section.getByText('41 tasks')).toBeVisible()
  await expect(section.getByTestId('import-team-901')).not.toBeChecked()
  await expect(section.getByTestId('import-next')).toBeDisabled()
  // A folder's tick chooses its lists, and only its lists.
  await section.getByTestId('import-group-901').check()
  await expect(section.getByTestId('import-team-901')).toBeChecked()
  await expect(section.getByTestId('import-team-903')).toBeChecked()
  await expect(section.getByTestId('import-team-902')).not.toBeChecked()
  await expect(section.getByTestId('whos-who')).toHaveCount(0)
  await section.getByTestId('import-next').click()
  await expect(section.getByTestId('whos-who')).toBeVisible()
  await expect(section.getByTestId('whos-who-1')).toContainText('12 tasks')
  await expect(section.getByText('Several people can be on one task, as in ClickUp.')).toBeVisible()
  // Ticking another list asks again who is on them.
  await section.getByTestId('import-team-902').check()
  await expect(section.getByTestId('whos-who')).toHaveCount(0)
  await section.getByTestId('import-team-902').uncheck()
  await section.getByTestId('import-next').click()

  await section.getByTestId('import-attachments').click()
  await section.getByTestId('import-start').click()
  await expect.poll(() => started).toBe(true)
  const start = sent.find((s) => s.path === '/api/import/clickup')!
  expect(start.body).toEqual({ token: TOKEN, teams: ['901', '903'], people: {}, options: { attachments: false } })
  expect(sent.find((s) => s.path === '/api/import/clickup/people')!.body).toEqual({ token: TOKEN, teams: ['901', '903'] })
  // Running, the panel is the import's progress, and the token is nowhere on the page.
  await expect(section.getByTestId('import-progress-901')).toBeVisible()
  await expect(section.getByTestId('import-key')).toHaveCount(0)
  expect(await page.content()).not.toContain(TOKEN)
})
