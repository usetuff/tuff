import { expect, test, type Browser, type Page } from '@playwright/test'
import { PASSWORD } from './helpers.js'

/** One request as whoever is signed in on the page. */
export async function asks<T = Record<string, unknown>>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ([m, p, b]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
      const r = await fetch(p as string, {
        method: m as string,
        headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(b === undefined ? {} : { body: JSON.stringify(b) }),
      })
      const answer = await r.json().catch(() => ({}))
      return { ...(answer as object), status_of: r.status }
    },
    [method, path, body] as const,
  ) as Promise<T>
}

/** A second person, joined by an invitation of the page's owner, in a browser of their own. */
export async function somebody(page: Page, browser: Browser, name: string): Promise<Page> {
  const project = (await asks<{ projects: { id: string }[] }>(page, 'GET', '/api/projects')).projects[0]!.id
  const invite = (await asks<{ token: string }>(page, 'POST', '/api/invites', { project_ids: [project] })).token
  const baseURL = test.info().project.use.baseURL ?? 'http://localhost:5180'
  const them = await (await browser.newContext({ baseURL })).newPage()
  await them.goto(`/invite/${invite}`)
  await them.getByTestId('join-name').fill(name)
  await them.getByTestId('join-email').fill(`${name.toLowerCase().replace(/\W/g, '')}${Date.now()}@example.com`)
  await them.getByTestId('join-password').fill(PASSWORD)
  await them.getByTestId('join').click()
  await expect(them.locator('aside [data-project]').first()).toBeVisible({ timeout: 20_000 })
  return them
}

export const words = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
