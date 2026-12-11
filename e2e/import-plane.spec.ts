import { test, expect, type Request } from '@playwright/test'
import { login, openSettings } from './helpers.js'

/*
 * Plane Cloud's panel.
 *
 * The check's server cannot be made to talk to a Plane, and must not talk to
 * the real one: the three Plane doors are answered here, by `page.route`, as
 * `server/test/plane.test.ts` proves the server answers them against a
 * stubbed Plane. What is under test is the screen: what it asks for before
 * the button can be pressed, the projects ticked by what has work in them,
 * Who's who after Next with the email matches already chosen, *Bring
 * attachments*, what is sent to start, and the key gone from the page after.
 */
const KEY = 'plane_api_0123456789abcdef0123456789abcdef'
const WEB = '0a000000-0000-4000-8000-000000000001'
const OPS = '0a000000-0000-4000-8000-000000000002'
const ANA = '2c000000-0000-4000-8000-000000000001'

test('an import from Plane asks for its workspace and key, says who is who, and starts with what was chosen', async ({ page }) => {
  await login(page)
  const sent: { path: string; body: Record<string, unknown> }[] = []
  let started = false
  await page.route(
    (u) => u.pathname.startsWith('/api/import/plane'),
    async (r) => {
      const q: Request = r.request()
      const path = new URL(q.url()).pathname
      const body = JSON.parse(q.postData() ?? '{}') as Record<string, unknown>
      sent.push({ path, body })
      if (path === '/api/import/plane/projects') {
        return r.fulfill({
          json: {
            teams: [
              { id: WEB, key: 'WEB', name: 'Website', issues: 41 },
              { id: OPS, key: 'OPS', name: 'Ops', issues: 0 },
            ],
          },
        })
      }
      if (path === '/api/import/plane/people') {
        return r.fulfill({
          json: {
            people: [
              { key: ANA, name: 'Ana from Plane', email: 'ana@else.example', tasks: 12 },
              { key: '2c000000-0000-4000-8000-000000000002', name: 'Ben from Plane', email: null, tasks: 3 },
            ],
            matched: {},
            several: true,
          },
        })
      }
      started = true
      return r.fulfill({ status: 202, json: { id: '9f000000-0000-4000-8000-000000000001' } })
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
                  id: '9f000000-0000-4000-8000-000000000001',
                  source: 'plane',
                  teams: [{ id: WEB, key: 'WEB', name: 'Website', issues: 41 }],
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
  await section.getByTestId('import-plane').click()
  const find = section.getByTestId('import-find')
  await expect(find).toBeDisabled()
  // Plane Cloud's address is the workspace; another address is not.
  await section.getByTestId('import-workspace').fill('https://plane.acme.com/acme')
  await section.getByTestId('import-key').fill(KEY)
  await expect(find).toBeDisabled()
  await section.getByTestId('import-workspace').fill('https://app.plane.so/acme/projects/')
  await expect(find).toBeEnabled()
  await find.click()

  // What has work in it comes ticked; nothing about people until Next.
  await expect(section.getByTestId(`import-team-${WEB}`)).toBeChecked()
  await expect(section.getByTestId(`import-team-${OPS}`)).not.toBeChecked()
  await expect(section.getByText('41 work items')).toBeVisible()
  await expect(section.getByTestId('whos-who')).toHaveCount(0)
  await expect(section.getByTestId('import-start')).toHaveCount(0)
  await section.getByTestId('import-next').click()
  await expect(section.getByTestId('whos-who')).toBeVisible()
  await expect(section.getByTestId(`whos-who-${ANA}`)).toContainText('12 tasks')
  await expect(section.getByText('Several people can be on one task, as in Plane.')).toBeVisible()
  // Ticking another project asks again who is on them.
  await section.getByTestId(`import-team-${OPS}`).check()
  await expect(section.getByTestId('whos-who')).toHaveCount(0)
  await section.getByTestId(`import-team-${OPS}`).uncheck()
  await section.getByTestId('import-next').click()

  await section.getByTestId('import-attachments').click()
  await section.getByTestId('import-start').click()
  await expect.poll(() => started).toBe(true)
  const start = sent.find((s) => s.path === '/api/import/plane')!
  expect(start.body).toEqual({ key: KEY, workspace: 'acme', teams: [WEB], people: {}, options: { attachments: false } })
  expect(sent.find((s) => s.path === '/api/import/plane/people')!.body).toEqual({ key: KEY, workspace: 'acme', teams: [WEB] })
  // Running, the panel is the import's progress, and the key is nowhere on the page.
  await expect(section.getByTestId(`import-progress-${WEB}`)).toBeVisible()
  await expect(section.getByTestId('import-key')).toHaveCount(0)
  expect(await page.content()).not.toContain(KEY)
})
