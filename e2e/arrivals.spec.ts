import { test, expect } from '@playwright/test'
import { login } from './helpers.js'

/* A task made elsewhere comes in. */
test('a task made elsewhere comes into the list and onto the board, and those already there do not', async ({ page }) => {
  await login(page)
  await page.goto('/')
  await expect.poll(() => new URL(page.url()).pathname.length).toBeGreaterThan(1)
  const send = (path: string, body: unknown) =>
    page.evaluate(
      async ({ path, body }) => {
        const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
        const headers = { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` }
        return (await (await fetch(`/api${path}`, { method: 'POST', headers, body: JSON.stringify(body) })).json()) as {
          id: string
          slug: string
        }
      },
      { path, body },
    )
  const project = await send('/projects', { name: `Arrivals ${Date.now()}` })
  const old = await send(`/projects/${project.id}/tasks`, { title: 'Here already' })
  const ws = new URL(page.url()).pathname.split('/')[1]
  for (const [view, mark] of [
    ['list', 'data-task-row'],
    ['board', 'data-card'],
  ]) {
    await page.goto(`/${ws}/${project.slug}/tasks?view=${view}`)
    await expect(page.locator(`[${mark}="${old.id}"]`)).toBeVisible()
    await page.waitForLoadState('networkidle')
    const made = await send(`/projects/${project.id}/tasks`, { title: `Made while ${view} is open` })
    await expect(page.locator(`[${mark}="${made.id}"][data-arrived]`)).toBeVisible()
    await expect(page.locator(`[${mark}="${old.id}"][data-arrived]`)).toHaveCount(0)
  }
})
