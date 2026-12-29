import { test, expect, type Page, type Route } from '@playwright/test'
import { drawnWhole, login, openProject } from './helpers.js'

/**
 * An agent disconnected from its page, and its open tasks given to somebody
 * by the same press. Who may take them,
 * the schedule, the notes and every refusal are the server's tests
 * (`agent-handover.test.ts`); here, what the window says, that it opens
 * whole, and what it says after when some could not be given.
 */

type Made = { token: string; old: string; helper: string; oldName: string; helperName: string; website: string; other: string }

/** Two agents and three tasks of the first: one timed on Website, one plain there, one where the second is not. */
async function ready(page: Page): Promise<Made> {
  return page.evaluate(async (n) => {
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
    const website = projects.find((p) => p.name === 'Website')!.id
    const { id: other } = (await ask('/api/projects', { name: `Elsewhere ${n}` })) as { id: string }
    const agent = async (name: string, project_ids: string[]) =>
      ((await ask('/api/agents', { name, project_ids, reach: 'runner' })) as { agent_id: string }).agent_id
    const [oldName, helperName] = [`Leaver ${n}`, `Helper ${n}`]
    const old = await agent(oldName, [website, other])
    const helper = await agent(helperName, [website])
    const give = (project: string, title: string, more: object = {}) =>
      ask(`/api/projects/${project}/tasks`, { title, assignee_ids: [old], ...more })
    await give(website, `Plain ${n}`)
    await give(website, `Timed ${n}`, {
      repeat: { every: 'week', weekdays: [1, 2, 3, 4, 5] },
      repeat_at: { time: '09:00', zone: 'UTC' },
    })
    await give(other, `Away ${n}`)
    return { token, old, helper, oldName, helperName, website, other }
  }, String(Date.now()).slice(-6))
}

test('disconnecting an agent offers its open tasks to somebody, says what could not be given, and is one line in the project', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await login(page)
  const made = await ready(page)
  const headers = { authorization: `Bearer ${made.token}`, 'x-api-version': '1' }
  const slug = new URL(page.url()).pathname.split('/')[1]!
  const dialog = page.getByTestId('agent-disconnect-dialog')
  try {
    await page.goto(`/${slug}/members/${made.old}`)
    await page.getByTestId('agent-menu').click()
    await expect(page.getByTestId('agent-disconnect')).toBeVisible()

    /* Whole from its first frame: it knows its numbers before it is drawn. */
    const heights = await drawnWhole(page, '[data-testid="agent-disconnect-dialog"]', () => page.getByTestId('agent-disconnect').click())
    expect(heights).toHaveLength(1)
    await expect(dialog.getByTestId('agent-handover-count')).toHaveText('3 open tasks, 1 on a schedule')
    await expect(dialog).toContainText('A scheduled task runs only while an agent is on it.')
    const to = dialog.getByTestId('agent-handover-to')
    await expect(to).toHaveText('No one')
    await expect(dialog.getByTestId('agent-handover-starts')).toBeHidden()

    /* Chosen, and nothing in the window moves. The agent itself is not offered. */
    await to.click()
    await expect(page.locator(`[data-who-menu] [data-who-pick="${made.old}"]`)).toHaveCount(0)
    await page.locator(`[data-who-menu] [data-who-pick="${made.helper}"]`).click()
    await expect(page.locator('[data-who-menu]')).toHaveCount(0)
    await expect(to).toContainText(made.helperName)
    await expect(dialog.getByTestId('agent-handover-starts')).toHaveText('The agent starts work on them.')
    await expect(dialog.getByTestId('agent-handover-starts')).toBeVisible()
    await expect(dialog.getByText('A scheduled task runs only while an agent is on it.')).toBeHidden()
    const height = async () => Math.round((await dialog.boundingBox())!.height)
    expect(await height()).toBe(heights[0])

    const [answer] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().endsWith(`/api/agents/${made.old}`)),
      page.getByTestId('agent-disconnect-go').click(),
    ])
    expect(answer.request().postDataJSON()).toEqual({ hand_to: made.helper })
    expect(await answer.json()).toEqual({ ok: true, handed: 2, not_handed: 1 })

    /* It stays, as tall as it was, to say what was left. */
    const after = page.getByTestId('agent-disconnect-after')
    await expect(after).toContainText(`2 tasks given to ${made.helperName}.`)
    await expect(after).toContainText(`1 task couldn’t be given to ${made.helperName}. Give it to someone else.`)
    expect(await height()).toBe(heights[0])
    await page.getByTestId('agent-disconnect-done').click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('[data-members-column] [data-agent]').filter({ hasText: made.oldName })).toHaveCount(0, { timeout: 15_000 })

    const read = await page.request.get(`/api/activity?project=${made.website}&limit=20`, { headers })
    const { events } = (await read.json()) as { events: { action: string; meta: { taken_off?: string } }[] }
    expect(events.filter((e) => e.action === 'task.handover' && e.meta.taken_off === made.oldName)).toHaveLength(1)
    await openProject(page, 'Website')
    await page.getByTestId('tool-activity').click()
    await expect(page.getByText(`2 open tasks from ${made.oldName} to ${made.helperName}`)).toBeVisible({ timeout: 15_000 })
  } finally {
    for (const id of [made.old, made.helper]) await page.request.delete(`/api/agents/${id}`, { headers })
    await page.request.delete(`/api/projects/${made.other}`, { headers })
  }
})

test('the window sends what it shows: too many to give, a number not read, somebody who has gone, and nothing taken back on its way', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await login(page)
  const made = await ready(page)
  const headers = { authorization: `Bearer ${made.token}`, 'x-api-version': '1' }
  const slug = new URL(page.url()).pathname.split('/')[1]!
  const dialog = page.getByTestId('agent-disconnect-dialog')
  const to = dialog.getByTestId('agent-handover-to')
  const cancel = page.getByTestId('agent-disconnect-cancel')
  const open = async () => {
    await page.goto(`/${slug}/members/${made.old}`)
    await page.getByTestId('agent-menu').click()
    const heights = await drawnWhole(page, '[data-testid="agent-disconnect-dialog"]', () => page.getByTestId('agent-disconnect').click())
    expect(heights).toHaveLength(1)
    return heights[0]
  }
  const asked = `**/api/agents/${made.old}/handover`
  try {
    /* More than one press gives: no choice, and as tall as with one. */
    await page.route(asked, (route) => route.fulfill({ json: { tasks: 240, scheduled: 1 } }))
    const tall = await open()
    await expect(dialog.getByTestId('agent-handover-count')).toHaveText('240 open tasks, 1 on a schedule')
    await expect(dialog.getByTestId('agent-handover-many')).toContainText('You can give up to 100 tasks at once.')
    await expect(to).toBeHidden()
    await cancel.click()
    await expect(dialog).toBeHidden()
    await page.unroute(asked)

    /* A number that could not be read leaves the choice there. */
    await page.route(asked, (route) => route.fulfill({ status: 500, json: { error: { code: 'internal' } } }))
    expect(await open()).toBe(tall)
    await expect(dialog.getByTestId('agent-handover-count')).toHaveText('Its open tasks')
    await to.click()
    await page.locator(`[data-who-menu] [data-who-pick="${made.helper}"]`).click()
    await expect(to).toContainText(made.helperName)

    /* Whoever was chosen goes, and is still who is shown and who is sent. */
    expect((await page.request.delete(`/api/agents/${made.helper}`, { headers })).status()).toBe(200)
    let release = () => {}
    const gate = new Promise<void>((done) => (release = done))
    await page.route(`**/api/agents/${made.old}`, async (route) => {
      if (route.request().method() === 'DELETE') await gate
      await route.continue()
    })
    const sent = page.waitForRequest((r) => r.method() === 'DELETE' && r.url().endsWith(`/api/agents/${made.old}`))
    await page.getByTestId('agent-disconnect-go').click()
    expect((await sent).postDataJSON()).toEqual({ hand_to: made.helper })

    /* On its way: nothing shuts the window as if it had been taken back. */
    await expect(cancel).toBeDisabled()
    await expect(dialog.getByTestId('dialog-close')).toBeDisabled()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    await expect(dialog).toBeVisible()
    release()
    await expect(dialog.getByRole('alert')).toHaveText('Choose someone in this workspace.')
    await expect(to).toContainText(made.helperName)
    expect(Math.round((await dialog.boundingBox())!.height)).toBe(tall)
    await cancel.click()
    await expect(dialog).toBeHidden()
    expect((await page.request.get(`/api/agents/${made.old}/handover`, { headers })).status()).toBe(200)
  } finally {
    for (const id of [made.old, made.helper]) await page.request.delete(`/api/agents/${id}`, { headers })
    await page.request.delete(`/api/projects/${made.other}`, { headers })
  }
})

test('a choice made before a late number is kept and refused with why, and a press with no answer lets the window go', async ({ page }) => {
  test.setTimeout(90_000)
  await page.clock.install()
  await login(page)
  const made = await ready(page)
  const headers = { authorization: `Bearer ${made.token}`, 'x-api-version': '1' }
  const slug = new URL(page.url()).pathname.split('/')[1]!
  const dialog = page.getByTestId('agent-disconnect-dialog')
  const to = dialog.getByTestId('agent-handover-to')
  const go = page.getByTestId('agent-disconnect-go')
  const height = async () => Math.round((await dialog.boundingBox())!.height)
  const only = (method: string, then: (route: Route) => Promise<void>) => (route: Route) =>
    route.request().method() === method ? then(route) : route.continue()
  const [asked, press] = [`**/api/agents/${made.old}/handover`, `**/api/agents/${made.old}`]
  try {
    /* The number comes after somebody was chosen, and is too many for a press. */
    let count = () => {}
    const counted = new Promise<void>((done) => (count = done))
    await page.route(asked, async (route) => {
      await counted
      await route.fulfill({ json: { tasks: 240, scheduled: 0 } })
    })
    await page.goto(`/${slug}/members/${made.old}`)
    await page.getByTestId('agent-menu').click()
    await page.getByTestId('agent-disconnect').click()
    await expect(dialog.getByTestId('agent-handover-count')).toHaveText('Its open tasks')
    const tall = await height()
    await to.click()
    await page.locator(`[data-who-menu] [data-who-pick="${made.helper}"]`).click()
    count()
    await expect(dialog.getByTestId('agent-handover-count')).toHaveText('240 open tasks')
    await expect(to).toContainText(made.helperName)
    await expect(dialog.getByTestId('agent-handover-many')).toBeHidden()
    const why = 'You can give up to 100 tasks at once. Give some away on the board first.'
    const refuse = only('DELETE', (route) => route.fulfill({ status: 409, json: { error: { code: 'too_many', message: why } } }))
    await page.route(press, refuse)
    const [sent] = await Promise.all([page.waitForRequest((r) => r.method() === 'DELETE' && r.url().endsWith(made.old)), go.click()])
    expect(sent.postDataJSON()).toEqual({ hand_to: made.helper })
    await expect(dialog.getByRole('alert')).toHaveText(why)
    expect(await height()).toBe(tall)
    await page.unroute(press, refuse)

    /* No answer: held for fifteen seconds, and then it says so and shuts. */
    let answer = () => {}
    const answered = new Promise<void>((done) => (answer = done))
    await page.route(
      press,
      only('DELETE', async (route) => {
        await answered
        await route.fulfill({ json: { ok: true, handed: 3, not_handed: 0 } })
      }),
    )
    await go.click()
    await expect(dialog.getByTestId('dialog-close')).toBeDisabled()
    await page.clock.fastForward('00:14')
    await expect(dialog.getByTestId('dialog-close')).toBeDisabled()
    await expect(dialog.getByTestId('agent-disconnect-unsure')).toBeHidden()
    await page.clock.fastForward('00:02')
    await expect(dialog.getByTestId('agent-disconnect-unsure')).toHaveText(
      'There’s no answer yet. Check in a minute whether it’s still in People & Agents.',
    )
    await expect(dialog.getByTestId('agent-disconnect-unsure')).toBeVisible()
    await expect(dialog.getByTestId('dialog-close')).toBeEnabled()
    expect(await height()).toBe(tall)
    await page.getByTestId('agent-disconnect-shut').click()
    await expect(dialog).toBeHidden()

    /* The answer after all: the people are read again, and nobody is taken anywhere. */
    const read = page.waitForRequest((r) => r.method() === 'GET' && new URL(r.url()).pathname === '/api/agents')
    answer()
    await read
    expect(new URL(page.url()).pathname).toBe(`/${slug}/members/${made.old}`)
  } finally {
    for (const id of [made.old, made.helper]) await page.request.delete(`/api/agents/${id}`, { headers })
    await page.request.delete(`/api/projects/${made.other}`, { headers })
  }
})

test('an agent with nothing open is disconnected as it always was', async ({ page }) => {
  await login(page)
  const made = await page.evaluate(async (n) => {
    const { access_token: token } = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token: string }
    const headers = { authorization: `Bearer ${token}`, 'x-api-version': '1', 'content-type': 'application/json' }
    const { projects } = (await (await fetch('/api/projects', { headers })).json()) as { projects: { id: string }[] }
    const r = await fetch('/api/agents', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `Idle ${n}`, project_ids: [projects[0]!.id], reach: 'mcp' }),
    })
    return ((await r.json()) as { agent_id: string }).agent_id
  }, String(Date.now()).slice(-6))
  const slug = new URL(page.url()).pathname.split('/')[1]!
  await page.goto(`/${slug}/members/${made}`)
  await page.getByTestId('agent-menu').click()
  const heights = await drawnWhole(page, '[data-testid="agent-disconnect-dialog"]', () => page.getByTestId('agent-disconnect').click())
  expect(heights).toHaveLength(1)
  await expect(page.getByTestId('agent-disconnect-dialog')).toContainText('It comes off its open tasks right away')
  await expect(page.getByTestId('agent-handover')).toHaveCount(0)
  const [sent] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'DELETE' && r.url().endsWith(`/api/agents/${made}`)),
    page.getByTestId('agent-disconnect-go').click(),
  ])
  expect(sent.postData()).toBeNull()
  await expect(page.getByTestId('agent-disconnect-dialog')).toBeHidden()
})
