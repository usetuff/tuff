import { test, expect, type Page } from '@playwright/test'
import { login } from './helpers.js'

/**
 * An agent whose connection the server ended says so on its page, with the
 * reason and the way back.
 * When it is said, and to whom, is the server's tests
 * (`agent-disconnected.test.ts`); here the answer of `GET /api/agents`
 * carries it, since a real one takes a token ten seconds spent.
 */

/** An agent of mine on Website, connected now. */
async function anAgent(page: Page) {
  const made = await page.evaluate(async (n) => {
    const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const h = { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' }
    const projects = (await (await fetch('/api/projects', { headers: h })).json()) as { projects: { id: string; name: string }[] }
    const p = projects.projects.find((x) => x.name === 'Website')!
    const agent = await fetch('/api/agents', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ name: `Gone ${String(n).slice(-5)}`, project_ids: [p.id], reach: 'mcp' }),
    })
    if (!agent.ok) return { error: `agents ${agent.status}` }
    return { id: ((await agent.json()) as { agent_id: string }).agent_id, ws: location.pathname.split('/')[1] ?? '' }
  }, Date.now())
  if ('error' in made) throw new Error(made.error)
  return made
}

test('an agent the server disconnected says why, and the way back is its settings', async ({ page }) => {
  await login(page)
  await page.locator('aside [data-project]').first().waitFor({ timeout: 30_000 })
  const agent = await anAgent(page)
  let gone: { why: string; at: string } | null = { why: 'reused', at: new Date().toISOString() }
  await page.route(
    (url) => url.pathname === '/api/agents',
    async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const r = await route.fetch()
      const body = (await r.json()) as { agents: { actor_id: string }[] }
      return route.fulfill({
        response: r,
        json: { ...body, agents: body.agents.map((a) => (a.actor_id === agent.id && gone ? { ...a, disconnected: gone } : a)) },
      })
    },
  )

  await page.goto(`/${agent.ws}/members/${agent.id}`)
  const said = page.locator('[data-agent-disconnected]')
  await expect(said).toBeVisible({ timeout: 30_000 })
  await expect(said).toContainText('Disconnected')
  await expect(said).toContainText('Its sign-in was used twice, so Tuff ended it to be safe.')

  // The way back: Settings, where the steps are, with the reason still over them.
  await page.getByTestId('agent-connect-again').click()
  await expect(page.locator('[data-agent-setup]')).toBeVisible()
  await expect(said).toBeVisible()

  // A reason this build does not know says only that it did.
  gone = { why: 'something_new', at: new Date().toISOString() }
  await page.reload()
  await expect(said).toBeVisible()
  await expect(said).not.toContainText('something_new')

  // Connected again, the line is gone.
  gone = null
  await page.reload()
  await expect(page.locator('[data-agent-setup]')).toBeVisible()
  await expect(said).toHaveCount(0)
})
