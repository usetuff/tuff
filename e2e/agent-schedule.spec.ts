import { test, expect, type Page } from '@playwright/test'
import { drawnWhole, login, openProject } from './helpers.js'

/**
 * A task that runs its agent at a time.
 *
 * Set from the task's facts, said above its runs with the next run and who
 * set it, run at once with Run now, and taken off again. Who may, and what
 * the worker does when the time comes, are the server's tests
 * (`server/test/agent-schedule.test.ts`).
 */

async function asRunner(
  page: Page,
  token: string,
  path: string,
  body: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return page.evaluate(
    async ([t, p, b]) => {
      const r = await fetch(`/api${p}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${t}`, 'x-api-version': '1', 'content-type': 'application/json' },
        body: JSON.stringify(b),
      })
      return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> }
    },
    [token, path, body] as const,
  )
}

const HELLO = {
  machine: 'MacBook-Pro',
  version: '0.5.0',
  clis: [{ name: 'claude', version: '2.1.332', path: '/usr/local/bin/claude', outdated: false, others: [] }],
  running: [] as string[],
}
const CLAIM = { machine: 'MacBook-Pro', cli: 'claude', cli_version: '2.1.332' }

test('a time is set from the task’s facts, said above its runs, run now once, and taken off', async ({ page }) => {
  await login(page)
  await openProject(page, 'Website')
  const stamp = Date.now()

  /* An agent reached by runner, connected by me and given a task by me. */
  const made = await page.evaluate(async (n) => {
    const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const h = { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' }
    const projects = (await (await fetch('/api/projects', { headers: h })).json()) as { projects: { id: string; name: string }[] }
    const p = projects.projects.find((x) => x.name === 'Website')!
    const agent = await fetch('/api/agents', {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ name: `Auditor ${String(n).slice(-5)}`, project_ids: [p.id], reach: 'runner' }),
    })
    if (!agent.ok) return { error: `agents ${agent.status}` }
    const { agent_id, token } = (await agent.json()) as { agent_id: string; token: string }
    const t = await fetch(`/api/projects/${p.id}/tasks`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ title: `Audit ${n}`, assignee_ids: [agent_id] }),
    })
    if (!t.ok) return { error: `task ${t.status}` }
    return { token }
  }, stamp)
  if ('error' in made) throw new Error(made.error)

  /* Its first run, from being given the task, taken and finished. */
  expect((await asRunner(page, made.token, '/runner/hello', HELLO)).status).toBe(200)
  const claimed = await asRunner(page, made.token, '/runner/claim', CLAIM)
  expect(claimed.status).toBe(200)
  const first = (claimed.body.run as { id: string }).id
  expect((await asRunner(page, made.token, `/runner/runs/${first}/finish`, { outcome: 'done' })).status).toBe(200)

  await page.reload()
  await expect(page.getByTestId('tool-tasks')).toBeVisible({ timeout: 30_000 })
  const row = page.locator('[data-open-task]').filter({ hasText: `Audit ${stamp}` })
  await expect(row.first()).toBeVisible({ timeout: 15_000 })
  await row.first().click()

  /* With an agent on it, the task offers a schedule, and has none. */
  const pick = page.getByTestId('task-schedule')
  await expect(pick).toHaveText('Not scheduled')
  await expect(page.locator('[data-task-schedule]')).toHaveCount(0)

  /* The menu opens whole, with what the task suggests. */
  const heights = await drawnWhole(page, '[data-schedule-menu]', () => pick.click())
  expect(heights, `the menu changed height: ${heights.join(' → ')}`).toHaveLength(1)
  await page.locator('[data-schedule-pick="Every weekday at 09:00"]').click()
  await expect(page.locator('[data-schedule-menu]')).toHaveCount(0)

  /* Said on the fact and above the runs: the next run and who set it. */
  await expect(pick).toHaveText('Every weekday at 09:00')
  const block = page.locator('[data-task-schedule]')
  await expect(block.locator('[data-schedule-said]')).toHaveText('Every weekday at 09:00')
  await expect(block.locator('[data-schedule-next]')).toHaveText(/^Next run: .+ · Set by /, { timeout: 15_000 })

  /* The time changed in the menu keeps the days. */
  await pick.click()
  await page.getByTestId('schedule-time').fill('22:30')
  await page.getByTestId('schedule-time').press('Enter')
  await page.keyboard.press('Escape')
  await expect(pick).toHaveText('Every weekday at 22:30')

  /* Run now: a run on the task, said as Run now; not twice in fifteen minutes. */
  await block.getByTestId('schedule-run-now').click()
  await expect(block.getByRole('status')).toHaveText(/^Started/)
  await expect(page.locator('[data-task-runs] [data-run-row]').first()).toContainText('Run now by ', { timeout: 15_000 })
  await block.getByTestId('schedule-run-now').click()
  await expect(block.getByRole('alert')).toHaveText(/less than 15 minutes/)

  /* Stopped after five failed runs: the block says why, and the
     same time entered again is sent, which starts it. The five failures are
     the server's to count (`agent-schedule.test.ts`); here its answer says so. */
  let stopped = true
  await page.route(/\/api\/tasks\/[0-9a-f-]{36}$/, async (route) => {
    if (route.request().method() !== 'GET' || !stopped) {
      stopped = false
      return route.continue()
    }
    const answer = await route.fetch()
    const body = await answer.json()
    if (body.task?.repeat_at) Object.assign(body.task, { repeat_run_at: null, repeat_stopped_at: new Date().toISOString() })
    return route.fulfill({ response: answer, json: body })
  })
  await page.reload()
  const why = block.locator('[data-schedule-next]')
  await expect(why).toHaveText('Stopped after 5 failed runs in a row. Set the time again to restart it.', { timeout: 30_000 })
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/schedule-stopped.png` })
  await pick.click()
  const sent = page.waitForRequest((r) => r.method() === 'PATCH' && /\/api\/tasks\//.test(r.url()))
  await page.getByTestId('schedule-time').press('Enter')
  expect((await sent).postDataJSON().repeat_at).toMatchObject({ time: '22:30' })
  await page.keyboard.press('Escape')
  await expect(why).toHaveText(/^Next run: .+ · Set by /, { timeout: 15_000 })

  /* Taken off: the block goes, the fact says none. */
  await pick.click()
  await page.locator('[data-schedule-pick="none"]').click()
  await expect(pick).toHaveText('Not scheduled')
  await expect(page.locator('[data-task-schedule]')).toHaveCount(0)
})

test('an agent through MCP alone: the schedule says it runs when the agent next checks, the due date and Repeat say the schedule, and the time field saves only what was typed', async ({
  page,
}) => {
  await login(page)
  await openProject(page, 'Website')
  const stamp = Date.now()
  const name = `Checker ${String(stamp).slice(-5)}`

  /* An agent reached through MCP alone — nothing on its side for Tuff to start — given a task. */
  const made = await page.evaluate(
    async ([n, who]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const h = { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' }
      const projects = (await (await fetch('/api/projects', { headers: h })).json()) as { projects: { id: string; name: string }[] }
      const p = projects.projects.find((x) => x.name === 'Website')!
      const agent = await fetch('/api/agents', {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ name: who, project_ids: [p.id], reach: 'mcp' }),
      })
      if (!agent.ok) return { error: `agents ${agent.status}` }
      const { agent_id } = (await agent.json()) as { agent_id: string }
      const t = await fetch(`/api/projects/${p.id}/tasks`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ title: `Errors ${n}`, assignee_ids: [agent_id] }),
      })
      if (!t.ok) return { error: `task ${t.status}` }
      return { agent_id }
    },
    [stamp, name] as const,
  )
  if ('error' in made) throw new Error(made.error)

  await page.reload()
  await expect(page.getByTestId('tool-tasks')).toBeVisible({ timeout: 30_000 })
  const row = page.locator('[data-open-task]').filter({ hasText: `Errors ${stamp}` })
  await expect(row.first()).toBeVisible({ timeout: 15_000 })
  await row.first().click()
  const pick = page.getByTestId('task-schedule')
  await expect(pick).toHaveText('Not scheduled')

  /* The time field focused and left with nothing typed saves nothing: it
     saved "Every day at 09:00" with nobody choosing it. */
  let sent = 0
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && /\/api\/tasks\//.test(r.url())) sent++
  })
  await pick.click()
  await page.getByTestId('schedule-time').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-schedule-menu]')).toHaveCount(0)
  await page.waitForTimeout(500)
  expect(sent, 'nothing was written').toBe(0)
  await expect(pick).toHaveText('Not scheduled')

  /* Set by a press: the block says the agent does it the next time it checks, and where a runner is set up. */
  await pick.click()
  await page.locator('[data-schedule-pick="Every weekday at 09:00"]').click()
  const block = page.locator('[data-task-schedule]')
  await expect(block.locator('[data-schedule-checks-in]')).toContainText(`${name} does this the next time it checks its tasks.`)
  await expect(block.locator('[data-schedule-set-up-runner]')).toHaveAttribute(
    'href',
    new RegExp(`/members/${made.agent_id}\\?tab=settings$`),
  )

  /* One setting, read in two places: the due date's mark says the schedule's words, with no due date too. */
  await expect(page.getByTestId('task-repeat')).toContainText('Every weekday at 09:00')

  /* And the Repeat panel says these days are the schedule's, where counting from done was. */
  await page.getByTestId('task-due').click()
  await page.locator('[data-repeat-open]').click()
  await expect(page.locator('[data-repeat-runs-agent]')).toHaveText('Schedule: Every weekday at 09:00')
  await expect(page.getByTestId('repeat-from-done')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-due-menu]')).toHaveCount(0)
})
