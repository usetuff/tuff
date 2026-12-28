import { test, expect, type Page } from '@playwright/test'
import { drawnWhole, login, PASSWORD } from './helpers.js'

/**
 * Every agent in a workspace stopped by one press, and turned back on.
 * In the test's own studio, which no
 * test running beside it is given (`account()`), and always turned back on
 * at the end: a new workspace is on Duo, which has no agents to stop. Who
 * may, the runs, the schedule, the wakes and the race are the server's
 * tests (`agents-hold.test.ts`); here, what the owner presses and what
 * everybody sees.
 */

type Ready = { token: string; into: string; project: string; agent: { id: string; token: string } }

/** An agent on Website and a link into the studio, made by its owner. */
async function ready(page: Page): Promise<Ready> {
  const made = await page.evaluate(async (n) => {
    const { access_token: token } = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token: string }
    const ask = async (path: string, body?: unknown) => {
      const r = await fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      if (!r.ok) throw new Error(`${path} ${r.status}`)
      return r.json()
    }
    const { projects } = (await ask('/api/projects')) as { projects: { id: string; name: string }[] }
    const project = projects.find((p) => p.name === 'Website')!.id
    const agent = (await ask('/api/agents', { name: `Held ${String(n).slice(-5)}`, project_ids: [project], reach: 'mcp' })) as {
      agent_id: string
      token: string
    }
    const { token: into } = (await ask('/api/invites', { rights: [] })) as { token: string }
    return { token, into, project, agent: { id: agent.agent_id, token: agent.token } }
  }, Date.now())
  return made
}

/** Agents on again whatever happened, and the agent and whoever joined out of the studio. */
async function putBack(page: Page, made: Ready, joined: string | null) {
  const headers = { authorization: `Bearer ${made.token}`, 'x-api-version': '1' }
  await page.request.post('/api/workspace/agents/start', { headers, data: { start: true } })
  await page.request.delete(`/api/agents/${made.agent.id}`, { headers })
  if (joined) await page.request.delete(`/api/people/${joined}`, { headers })
}

/** The workspace's name in the address. */
const slugOf = (page: Page) => new URL(page.url()).pathname.split('/')[1]!

const bandOf = (page: Page) => page.getByTestId('agents-held-band')

/** Whether this device's own copy of the shell has agents stopped. */
const keptHeld = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const req = indexedDB.open('tracker-memory')
        req.onerror = () => resolve(false)
        req.onsuccess = () => {
          const db = req.result
          const all = db.transaction('answers').objectStore('answers').openCursor()
          let held = false
          all.onerror = () => resolve(false)
          all.onsuccess = () => {
            const at = all.result
            if (!at) {
              db.close()
              return resolve(held)
            }
            if (String(at.key).endsWith('|shell')) held ||= !!(at.value as { me?: { agents_hold?: unknown } }).me?.agents_hold
            at.continue()
          }
        }
      }),
  )

test('the owner stops all agents from Settings, everybody sees the band without a reload, an agent is refused, and one press turns them on', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000)
  await login(page)
  const stamp = Date.now()
  const ws = slugOf(page)
  const made = await ready(page)
  const them = await (await browser.newContext()).newPage()
  let joined: string | null = null
  try {
    /* Somebody else in it, with no right to press. */
    await them.goto(`/invite/${made.into}`)
    await them.getByTestId('join-name').fill(`Ren ${stamp}`)
    await them.getByTestId('join-email').fill(`ren-hold${stamp}@example.com`)
    await them.getByTestId('join-password').fill(PASSWORD)
    await them.getByTestId('join').click()
    await expect(them.getByTestId('nav-my')).toBeVisible({ timeout: 20_000 })
    joined = await them.evaluate(async () => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const r = await fetch('/api/me', { headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1' } })
      return ((await r.json()) as { actor: { id: string } }).actor.id
    })
    await expect(bandOf(them)).toHaveCount(0)
    await them.getByTestId('nav-settings').click()
    await expect(them.getByTestId('settings-section-profile')).toBeVisible({ timeout: 15_000 })
    await expect(them.getByTestId('settings-section-agents')).toHaveCount(0)

    await page.goto(`/${ws}/settings/agents`)
    const line = page.getByTestId('agents-hold')
    await expect(line).toContainText('Stop all agents', { timeout: 30_000 })
    await expect(bandOf(page)).toHaveCount(0)

    /* The window, whole from its first frame, and it says what will happen. */
    const heights = await drawnWhole(page, '[data-testid="agents-stop-dialog"]', () => page.getByTestId('agents-stop-all').click())
    expect(heights).toHaveLength(1)
    const ask = page.getByTestId('agents-stop-dialog')
    await expect(ask).toContainText('Work going now is stopped.')
    await expect(ask).toContainText('Nothing new starts.')
    await expect(ask).toContainText('Schedules wait.')
    await expect(ask).toContainText('Nothing is deleted.')

    /* Cancel sends nothing. */
    let sent = 0
    page.on('request', (r) => {
      if (r.url().includes('/workspace/agents/')) sent++
    })
    await ask.getByRole('button', { name: 'Cancel' }).click()
    await expect(ask).toBeHidden()
    expect(sent).toBe(0)

    await page.getByTestId('agents-stop-all').click()
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/workspace/agents/stop') && r.ok()),
      page.getByTestId('agents-stop-go').click(),
    ])
    await expect(ask).toBeHidden()
    await expect(bandOf(page)).toContainText('Agents are stopped.')
    await expect(bandOf(page).getByTestId('agents-turn-on')).toBeVisible()
    await expect(line).toContainText('No agent works until you turn them back on.')

    /* Everybody, live, with no button for who may not. */
    await expect(bandOf(them)).toContainText('Agents are stopped.', { timeout: 15_000 })
    await expect(bandOf(them).getByTestId('agents-turn-on')).toHaveCount(0)

    /* There from the first frame after a reload: it never changes height, and the columns under it never move. */
    await them.addInitScript(() => {
      const w = window as unknown as { tops: number[] }
      w.tops = []
      const look = () => {
        const band = document.querySelector('[data-testid="agents-held-band"]')
        const under = band?.nextElementSibling
        const top = under ? Math.round(under.getBoundingClientRect().top) : document.querySelector('[data-app-shell]') ? -1 : null
        if (top !== null && w.tops[w.tops.length - 1] !== top) w.tops.push(top)
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })
    /* What this device keeps is written a second after it changes, and the next window opens on that. */
    await expect.poll(() => keptHeld(them), { timeout: 10_000 }).toBe(true)
    await them.reload()
    await expect(bandOf(them)).toBeVisible({ timeout: 20_000 })
    await them.waitForTimeout(1500)
    const tops = await them.evaluate(() => (window as unknown as { tops: number[] }).tops)
    expect(tops).toHaveLength(1)
    expect(tops[0]).toBeGreaterThan(0)

    /* The agent is refused, and reads. */
    const as = { authorization: `Bearer ${made.agent.token}`, 'x-api-version': '1' }
    const no = await page.request.post(`/api/projects/${made.project}/tasks`, { headers: as, data: { title: 'By the agent' } })
    expect(no.status()).toBe(423)
    expect(((await no.json()) as { error: { code: string } }).error.code).toBe('agents_held')
    expect((await page.request.get(`/api/projects/${made.project}/tasks`, { headers: as })).ok()).toBe(true)

    /* On again from the band: gone for both, and Settings offers the press again. */
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/workspace/agents/start') && r.ok()),
      bandOf(page).getByTestId('agents-turn-on').click(),
    ])
    await expect(bandOf(page)).toHaveCount(0)
    await expect(bandOf(them)).toHaveCount(0, { timeout: 15_000 })
    await expect(page.getByTestId('agents-stop-all')).toBeVisible()

    /* Both presses are in the log. */
    await page.getByTestId('settings-section-audit').click()
    const log = page.locator('[data-section="audit"]')
    await expect(log).toContainText('stopped all agents', { timeout: 15_000 })
    await expect(log).toContainText('turned agents back on')
  } finally {
    await them.context().close()
    await putBack(page, made, joined)
  }
})

test('on a phone the band is under the bar with its button, in Settings and on every tab', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  const ws = slugOf(page)
  const made = await ready(page)
  try {
    await page.goto(`/${ws}/settings/agents`)
    await expect(page.getByTestId('agents-stop-all')).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('agents-stop-all').click()
    await page.getByTestId('agents-stop-go').click()
    const band = bandOf(page)
    await expect(band).toBeVisible({ timeout: 15_000 })
    const box = (await band.boundingBox())!
    expect(box.height).toBe(56)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    const button = (await band.getByTestId('agents-turn-on').boundingBox())!
    expect(button.x + button.width).toBeLessThanOrEqual(box.x + box.width)
    await page.getByTestId('tab-my').click()
    await expect(band).toBeVisible()
    await band.getByTestId('agents-turn-on').click()
    await expect(band).toHaveCount(0)
  } finally {
    await putBack(page, made, null)
  }
})
