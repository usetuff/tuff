import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { test, expect, type Locator, type Page } from '@playwright/test'
import { login } from './helpers.js'

/*
 * The pull request a task has, on its row in the list and its card on the
 * board: the
 * glyph for each state, the most relevant of several with how many, a press
 * that is the mark's own, and no row or card moved by it landing.
 *
 * Nothing talks to a code host here: the rows the webhook would have
 * written are written straight in, as the tables' owner, and taken out
 * again after.
 */
const require = createRequire(new URL('../server/package.json', import.meta.url))
const postgres = require('postgres') as typeof import('postgres').default

const NAMES = ['plain', 'open', 'draft', 'merged', 'closed', 'several'] as const
type Name = (typeof NAMES)[number]
type Staged = { ws: string; slug: string; project: string; tasks: Record<Name, { id: string; title: string }> }

/** A project of its own, with a task for each case. */
async function stage(page: Page): Promise<Staged> {
  const ws = new URL(page.url()).pathname.split('/')[1]!
  const made = await page.evaluate(
    async ({ names, n }) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const h = { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' }
      const p = (await (
        await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ name: `Marks ${n}` }) })
      ).json()) as { id: string; slug: string }
      const tasks: Record<string, { id: string; title: string }> = {}
      for (const name of names) {
        const title = `Has ${name} ${n}`
        const r = await fetch(`/api/projects/${p.id}/tasks`, { method: 'POST', headers: h, body: JSON.stringify({ title }) })
        tasks[name] = { id: ((await r.json()) as { id: string }).id, title }
      }
      return { project: p.id, slug: p.slug, tasks }
    },
    { names: [...NAMES], n: Date.now() },
  )
  return { ws, ...made } as Staged
}

/** Pull requests on those tasks, and a way to take them out again. */
async function pulls(s: Staged) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  const [t] = await sql<{ workspace_id: string; author_id: string }[]>`
    select workspace_id, author_id from task where id = ${s.tasks.open.id}`
  const [had] = await sql<{ id: string }[]>`
    select id from github_install where workspace_id = ${t!.workspace_id} and deleted_at is null`
  const install = had?.id ?? randomUUID()
  const some = () => 900_000_000 + Math.floor(Math.random() * 99_999_999)
  if (!had) {
    await sql`
      insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
      values (${install}, ${t!.workspace_id}, ${some()}, 'studio', 'Organization', ${t!.author_id})`
  }
  const link = randomUUID()
  await sql`
    insert into github_link (id, workspace_id, project_id, install_id, repo_id, repo_name, private, linked_by)
    values (${link}, ${t!.workspace_id}, ${s.project}, ${install}, ${some()}, 'studio/marks', true, ${t!.author_id})`
  for (const [on, number, state, draft] of [
    ['open', 41, 'open', false],
    ['draft', 42, 'open', true],
    ['merged', 43, 'merged', false],
    ['closed', 44, 'closed', false],
    ['several', 45, 'closed', false],
    ['several', 46, 'open', false],
    ['several', 47, 'merged', false],
  ] as const) {
    const id = randomUUID()
    await sql`
      insert into github_pull (id, workspace_id, project_id, link_id, number, title, url, state, draft)
      values (${id}, ${t!.workspace_id}, ${s.project}, ${link}, ${number}, 'A title nobody sees here',
              ${`https://github.com/studio/marks/pull/${number}`}, ${state}, ${draft})`
    await sql`
      insert into github_pull_task (workspace_id, project_id, pull_id, task_id, closes)
      values (${t!.workspace_id}, ${s.project}, ${id}, ${s.tasks[on].id}, false)`
  }
  return {
    sql,
    clear: async () => {
      await sql`delete from github_pull_task where project_id = ${s.project}`
      await sql`delete from github_pull where project_id = ${s.project}`
      await sql`delete from github_link where id = ${link}`
      if (!had) await sql`delete from github_install where id = ${install}`
      await sql.end()
    },
  }
}

const SAID: [Name, string, string, string][] = [
  ['open', 'open', '#41', 'Pull request #41: Open'],
  ['draft', 'draft', '#42', 'Pull request #42: Draft'],
  ['merged', 'merged', '#43', 'Pull request #43: Merged'],
  ['closed', 'closed', '#44', 'Pull request #44: Closed'],
  ['several', 'open', '3', '3 pull requests: Open'],
]

/** Each state on its own row or card, by glyph, words and address. */
async function says(at: (name: Name) => Locator) {
  await expect(at('plain')).toBeVisible({ timeout: 15_000 })
  for (const [name, state, text, words] of SAID) {
    const mark = at(name).locator('[data-pull-mark]')
    await expect(mark).toHaveCount(1)
    await expect(mark).toHaveAttribute('data-pull-mark', state)
    await expect(mark).toHaveText(text)
    await expect(mark).toHaveAccessibleName(words)
  }
  await expect(at('plain').locator('[data-pull-mark]')).toHaveCount(0)
  /* One is a link to where it lives; several are not a link to any of them. */
  const one = at('open').locator('a[data-pull-mark]')
  await expect(one).toHaveAttribute('href', 'https://github.com/studio/marks/pull/41')
  await expect(one).toHaveAttribute('target', '_blank')
  await expect(at('several').locator('a[data-pull-mark]')).toHaveCount(0)
}

/** Pressed, one opens a tab and the task stays shut; several open the task. */
async function presses(page: Page, at: (name: Name) => Locator, s: Staged) {
  await page.context().route('https://github.com/**', (r) => r.fulfill({ contentType: 'text/html', body: 'there' }))
  const before = page.url()
  const [tab] = await Promise.all([page.context().waitForEvent('page'), at('open').locator('[data-pull-mark]').click()])
  await tab.waitForURL('https://github.com/studio/marks/pull/41')
  await tab.close()
  expect(page.url()).toBe(before)
  await expect(page.getByTestId('task-title')).toHaveCount(0)

  await at('several').locator('[data-pull-mark]').click()
  await expect(page.getByTestId('task-title')).toHaveValue(s.tasks.several.title, { timeout: 15_000 })
}

test('the list says each task’s pull request, at one height, and hears it change', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await login(page)
  const s = await stage(page)
  const p = await pulls(s)
  try {
    await page.goto(`/${s.ws}/${s.slug}/tasks?view=list`)
    const row = (name: Name) => page.locator(`[data-task-row="${s.tasks[name].id}"]`)
    await says(row)

    /* The row with one is as tall as the row with none, and so is its title's line. */
    const plain = (await row('plain').boundingBox())!.height
    for (const name of NAMES) expect((await row(name).boundingBox())!.height, name).toBe(plain)

    /* Closed on its host: the next word about the project brings it, and no row moves. */
    const tops = await Promise.all(NAMES.map(async (n) => (await row(n).boundingBox())!.y))
    await p.sql`update github_pull set state = 'closed', updated_at = now() where project_id = ${s.project} and number = 41`
    await page.evaluate(async (id) => {
      const session = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      await fetch(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${session.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        body: JSON.stringify({ priority: 'high' }),
      })
    }, s.tasks.plain.id)
    await expect(row('open').locator('[data-pull-mark]')).toHaveAccessibleName('Pull request #41: Closed', { timeout: 15_000 })
    expect(await Promise.all(NAMES.map(async (n) => (await row(n).boundingBox())!.y))).toEqual(tops)

    await presses(page, row, s)
  } finally {
    await p.clear()
  }
})

test('a card on the board says it, and pressing it neither opens nor carries the card', async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 1000 })
  await login(page)
  const s = await stage(page)
  const p = await pulls(s)
  try {
    await page.goto(`/${s.ws}/${s.slug}/tasks?view=board`)
    const card = (name: Name) => page.locator('[data-card]').filter({ hasText: s.tasks[name].title })
    await says(card)
    /* Every card with one is as tall as the others with one. */
    const tall = (await card('open').boundingBox())!.height
    for (const [name] of SAID) expect((await card(name).boundingBox())!.height, name).toBe(tall)

    /* Held by the mark and carried off, the card stays in its column. */
    const moved: string[] = []
    page.on('request', (r) => {
      if (r.method() === 'PATCH' && r.url().includes('/api/tasks/')) moved.push(r.url())
    })
    const from = (await card('several').locator('[data-pull-mark]').boundingBox())!
    const home = (await card('several').boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + 24, from.y + 24, { steps: 4 })
    await page.mouse.move(home.x + home.width + 200, home.y + 40, { steps: 16 })
    await page.mouse.up()
    await expect(page.getByTestId('task-title')).toHaveCount(0)
    expect((await card('several').boundingBox())!.x).toBe(home.x)
    expect(moved).toEqual([])

    await presses(page, card, s)
  } finally {
    await p.clear()
  }
})
