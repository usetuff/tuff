import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { test, expect, type Page, type Route } from '@playwright/test'
import { add, drawnWhole, login, openProject } from './helpers.js'

/*
 * Several repositories on one project.
 *
 * Nothing talks to GitHub: what the server would say about the project's
 * repositories is kept here and answered in its place, and the pull
 * requests of the last test are written straight in, as the tables' owner.
 */
const require = createRequire(new URL('../server/package.json', import.meta.url))
const postgres = require('postgres') as typeof import('postgres').default

const shot = async (page: Page, id: string, name: string) => {
  if (!process.env.SHOTS_DIR) return
  await page.getByTestId(id).screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` })
}

type Link = { repo_id: string; repo_name: string; issues: boolean; private: boolean; linked_by_name: string; stopped_at: string | null }
const REPOS = [
  { id: 101, name: 'acme/web', private: true },
  { id: 102, name: 'acme/api', private: true },
  { id: 103, name: 'acme/handbook', private: false },
  { id: 104, name: 'acme/another-projects', private: true },
]

/** The project's repositories as the server keeps them, and what was asked of it. */
async function hub(page: Page, linked: number[], issues = false) {
  const links: Link[] = []
  const asked: string[] = []
  const link = (id: number, on: boolean) => {
    const r = REPOS.find((x) => x.id === id)!
    links.push({ repo_id: String(id), repo_name: r.name, issues: on, private: r.private, linked_by_name: 'Yuri', stopped_at: null })
  }
  for (const id of linked) link(id, issues)
  await page.route('**/api/github', (r: Route) =>
    r.fulfill({ json: { configured: true, install: { account_login: 'acme' }, can_install: true } }),
  )
  await page.route('**/api/github/repos', (r: Route) =>
    r.fulfill({
      json: {
        repos: REPOS.map((x) => ({
          ...x,
          project_id: x.id === 104 ? randomUUID() : links.some((l) => l.repo_id === String(x.id)) ? project : null,
        })),
      },
    }),
  )
  let project = ''
  await page.route(/\/api\/projects\/[0-9a-f-]+\/github(\/\d+)?$/, async (r: Route) => {
    const [, at, repo] = /projects\/([0-9a-f-]+)\/github(?:\/(\d+))?$/.exec(new URL(r.request().url()).pathname)!
    project = at!
    const method = r.request().method()
    if (method === 'GET') return r.fulfill({ json: { link: links[0] ?? null, links } })
    const body = (r.request().postDataJSON() ?? {}) as { repo_id?: number; issues?: boolean }
    asked.push(`${method} ${repo ?? 'first'} ${JSON.stringify(body)}`)
    const i = repo ? links.findIndex((l) => l.repo_id === repo) : 0
    if (method === 'DELETE') {
      links.splice(i, 1)
      return r.fulfill({ status: 204 })
    }
    const had = links[i]
    if (had && (!body.repo_id || String(body.repo_id) === had.repo_id)) had.issues = body.issues ?? had.issues
    else {
      if (!repo) links.splice(0, 1)
      link(Number(repo ?? body.repo_id), body.issues ?? false)
    }
    return r.fulfill({ json: { ok: true } })
  })
  return { links, asked }
}

test('a project’s settings: one repository as it was, more added beside it, each with its own sync and its own way out', async ({
  page,
}) => {
  const gh = await hub(page, [101])
  await login(page)
  await openProject(page, 'Website')
  const heights = await drawnWhole(page, '[data-testid="project-github"]', () => page.getByTestId('tool-settings').click())
  expect(heights).toHaveLength(1)

  // One: chosen in place, its sync under it, and nothing else but the way to a second.
  const panel = page.getByTestId('project-github')
  await expect(panel.getByTestId('github-repo')).toHaveValue('101')
  await expect(panel.getByTestId('github-unlink')).toHaveCount(0)
  await panel.scrollIntoViewIfNeeded()
  await shot(page, 'project-github', 'one-light')

  // Only those no project has are offered.
  const more = panel.getByTestId('github-add')
  await expect(more).toBeEnabled()
  await expect(more.locator('option')).toHaveText(['Add repository', 'acme/api', 'acme/handbook'])
  await more.selectOption({ label: 'acme/api' })
  const row = (name: string) => panel.locator(`[data-repo="${name}"]`)
  await expect(row('acme/web')).toBeVisible()
  await expect(row('acme/api')).toBeVisible()
  await expect(more).toHaveValue('')
  expect(gh.asked).toEqual(['PUT 102 {}'])

  // The switch of one is that one's.
  await row('acme/api').getByTestId('github-issues').click()
  await expect(row('acme/api').getByTestId('github-issues')).toBeChecked()
  await expect(row('acme/web').getByTestId('github-issues')).not.toBeChecked()
  expect(gh.asked.at(-1)).toBe('PUT 102 {"issues":true}')

  // A public one asks for its name before its issues are kept in sync, and not saying it changes nothing.
  await more.selectOption({ label: 'acme/handbook' })
  await expect(row('acme/handbook')).toBeVisible()
  page.once('dialog', (d) => d.dismiss())
  await row('acme/handbook').getByTestId('github-issues').click()
  expect(gh.asked.at(-1)).toBe('PUT 103 {}')
  page.once('dialog', (d) => d.accept('acme/handbook'))
  await row('acme/handbook').getByTestId('github-issues').click()
  await expect(row('acme/handbook').getByTestId('github-issues')).toBeChecked()
  expect(gh.asked.at(-1)).toBe('PUT 103 {"issues":true,"confirm":"acme/handbook"}')
  await shot(page, 'project-github', 'several-light')

  // On a phone nothing is wider than the panel.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(row('acme/handbook')).toBeVisible()
  await panel.scrollIntoViewIfNeeded()
  const over = await panel.evaluate((el) => {
    const edge = el.getBoundingClientRect().right
    return [...el.querySelectorAll('*')].some((x) => x.getBoundingClientRect().right > edge + 0.5)
  })
  expect(over).toBe(false)
  await shot(page, 'project-github', 'several-phone')
  await page.setViewportSize({ width: 1280, height: 720 })

  // Not unlinked, with nothing answering after it either: the row is as it was and says so.
  const down = (r: Route) => r.fulfill({ status: 500, json: { error: { code: 'internal', message: 'Something went wrong.' } } })
  await page.route('**/api/projects/*/github**', down)
  await row('acme/web').getByTestId('github-unlink').click()
  await expect(row('acme/web')).toContainText('Something went wrong.')
  await expect(row('acme/web')).not.toContainText('Unlinked')
  await expect(row('acme/web').getByTestId('github-unlink')).not.toHaveAttribute('aria-disabled', 'true')
  await page.unroute('**/api/projects/*/github**', down)
  expect(gh.links.length).toBe(3)

  // Pressed twice, the first goes and nothing else: its row keeps its place, and the next does not come under the pointer.
  const press = row('acme/web').getByTestId('github-unlink')
  await press.scrollIntoViewIfNeeded()
  const under = await row('acme/api').boundingBox()
  const at = (await press.boundingBox())!
  await page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2)
  await expect(row('acme/web')).toContainText('Unlinked')
  await expect(press).toHaveAttribute('aria-disabled', 'true')
  await expect(row('acme/web').getByTestId('github-issues')).toBeDisabled()
  await expect.poll(() => gh.links.length).toBe(2)
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
  expect(await row('acme/api').boundingBox()).toEqual(under)
  await shot(page, 'project-github', 'unlinked-light')
  expect(gh.links.map((l) => l.repo_name).sort()).toEqual(['acme/api', 'acme/handbook'])
  // On a phone too, where the line under its name takes two.
  await page.setViewportSize({ width: 390, height: 844 })
  const last = row('acme/api').getByTestId('github-unlink')
  await last.scrollIntoViewIfNeeded()
  const below = await row('acme/handbook').boundingBox()
  await last.dblclick()
  await expect(row('acme/api')).toContainText('Unlinked')
  expect(await row('acme/handbook').boundingBox()).toEqual(below)
  expect(gh.links.map((l) => l.repo_name)).toEqual(['acme/handbook'])
  await shot(page, 'project-github', 'unlinked-phone')
  await page.setViewportSize({ width: 1280, height: 720 })
  // With one left it is as one was, once opened again.
  await expect.poll(() => gh.links.length).toBe(1)
  await page.reload()
  await expect(panel.getByTestId('github-repo')).toHaveValue('103')
  expect(gh.links.map((l) => l.repo_name)).toEqual(['acme/handbook'])
})

test('a new task says which repository its issue is made in only where there are several in sync', async ({ page }) => {
  const gh = await hub(page, [101, 102], true)
  gh.links[1]!.issues = false
  await login(page)
  await openProject(page, 'Website')
  const open = () => page.getByTestId('create-new-task').click()
  await open()
  await expect(page.getByTestId('new-title')).toBeVisible()
  await expect(page.getByTestId('new-repository')).toHaveCount(0)
  await page.keyboard.press('Escape')

  gh.links[1]!.issues = true
  await page.reload()
  await expect(page.getByTestId('create-new-task')).toBeVisible({ timeout: 15_000 })
  await page.waitForLoadState('networkidle')
  // Drawn whole: the line is there with the window, not after it.
  const heights = await drawnWhole(page, '[role="dialog"]:has([data-testid="new-title"])', open)
  expect(heights).toHaveLength(1)
  const line = page.getByTestId('new-repository')
  await expect(line).toContainText('web')
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/new-light.png` })
  await line.locator('select').selectOption({ label: 'api' })
  await expect(line).toContainText('api')

  /* This project has no such repository on the real server, which would
     refuse it: what was asked is read, and the task made without it. */
  const title = `Repository ${Date.now()}`
  let sent: Record<string, unknown> = {}
  await page.route(/\/api\/projects\/[0-9a-f-]+\/tasks$/, async (r: Route) => {
    if (r.request().method() !== 'POST') return r.fallback()
    sent = r.request().postDataJSON() as Record<string, unknown>
    const { github_repo_id: _, ...rest } = sent
    await r.continue({ postData: JSON.stringify(rest) })
  })
  await page.getByTestId('new-title').fill(title)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByTestId('task-title')).toHaveValue(title, { timeout: 15_000 })
  expect(sent.github_repo_id).toBe(102)
})

test('two pull requests of one number are two rows, each saying its repository, and each opens its own merge', async ({ page }) => {
  await login(page)
  await openProject(page, 'Website')
  const title = `Two repositories ${Date.now()}`
  await add(page, 'new-task', title)
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  const made: { install?: string; links: string[] } = { links: [] }
  try {
    const [t] = await sql<{ id: string; workspace_id: string; project_id: string; author_id: string }[]>`
      select id, workspace_id, project_id, author_id from task where title = ${title} and deleted_at is null`
    const [had] = await sql<{ id: string }[]>`select id from github_install where workspace_id = ${t!.workspace_id} and deleted_at is null`
    const install = had?.id ?? randomUUID()
    if (!had) {
      await sql`insert into github_install (id, workspace_id, installation_id, account_login, account_type, installed_by)
                values (${install}, ${t!.workspace_id}, ${900_000_000 + Math.floor(Math.random() * 99_999_999)}, 'acme', 'Organization', ${t!.author_id})`
      made.install = install
    }
    const first = 900_000_000 + Math.floor(Math.random() * 99_999_990)
    for (const [i, name] of ['acme/web', 'acme/api'].entries()) {
      const [link, pull] = [randomUUID(), randomUUID()]
      made.links.push(link)
      await sql`insert into github_link (id, workspace_id, project_id, install_id, repo_id, repo_name, private, linked_by)
                values (${link}, ${t!.workspace_id}, ${t!.project_id}, ${install}, ${first + i}, ${name}, true, ${t!.author_id})`
      await sql`insert into github_pull (id, workspace_id, project_id, link_id, number, title, url, author_login, state, updated_at)
                values (${pull}, ${t!.workspace_id}, ${t!.project_id}, ${link}, 12, ${`Work in ${name}`},
                        ${`https://github.com/${name}/pull/12`}, 'yuri', 'open', now() - ${`${i} minutes`}::interval)`
      await sql`insert into github_pull_task (workspace_id, project_id, pull_id, task_id, closes)
                values (${t!.workspace_id}, ${t!.project_id}, ${pull}, ${t!.id}, false)`
    }
    await page.locator('[data-open-task]').filter({ hasText: title }).click()
    await expect(page.getByTestId('task-title')).toHaveValue(title, { timeout: 15_000 })
    await page.reload()
    const rows = page.getByTestId('task-pulls').locator('a[data-pull]')
    await expect(rows).toHaveCount(2, { timeout: 15_000 })
    await expect(rows.nth(0).locator('[data-repo]')).toHaveText('web')
    await expect(rows.nth(1).locator('[data-repo]')).toHaveText('api')
    await shot(page, 'task-pulls', 'pulls-light')

    /* What GitHub would say of the one asked about: each repository's own. */
    await page.route(/\/pulls\/12\/merge/, (r: Route) =>
      r.fulfill({
        json: {
          number: 12,
          title: 'Work in acme/api',
          url: 'https://github.com/acme/api/pull/12',
          files_url: 'https://github.com/acme/api/pull/12/files',
          head_ref: 'work',
          head_label: 'acme:work',
          author_login: 'yuri',
          base_ref: 'main',
          head_sha: 'a'.repeat(40),
          state: 'open',
          draft: false,
          mergeable: true,
          checks: 'success',
          additions: 12,
          deletions: 4,
          changed_files: 2,
          methods: ['squash'],
          may: true,
          why_not: null,
        },
      }),
    )
    const asked = page.waitForRequest((r) => /\/pulls\/12\/merge/.test(r.url()))
    await page.getByTestId('task-pulls').getByTestId('approve-merge').nth(1).click()
    expect((await asked).url()).toContain(`repo_id=${first + 1}`)
    await expect(page.getByTestId('merge-repo')).toHaveText('api')
    await shot(page, 'merge-dialog', 'merge-light')
    await page.keyboard.press('Escape')

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(rows).toHaveCount(2)
    for (const i of [0, 1]) {
      /* Asked until the page has taken the new width. */
      await expect
        .poll(() =>
          rows.nth(i).evaluate((a) => {
            const edge = a.getBoundingClientRect().right
            return [...a.querySelectorAll('*')].some((el) => el.getBoundingClientRect().right > edge + 0.5)
          }),
        )
        .toBe(false)
    }
    await shot(page, 'task-pulls', 'pulls-phone')
  } finally {
    if (made.links.length) {
      await sql`delete from github_pull where link_id in ${sql(made.links)}`
      await sql`delete from github_link where id in ${sql(made.links)}`
    }
    if (made.install) await sql`delete from github_install where id = ${made.install}`
    await sql.end()
  }
})
