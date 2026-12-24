import { test, expect, type Page } from '@playwright/test'
import { drawnWhole, login, openProject } from './helpers.js'

/**
 * A long comment folds to its first lines — `docs/specs/comments.md`, "A
 * long one folds" — and an agent's says the run it was written in.
 */

const long = (what: string) => ({
  type: 'doc',
  content: Array.from({ length: 80 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: `${what} line ${i + 1}` }] })),
})

/** An agent with a run going makes a task with a long description and reports on the one it was given. */
async function stage(page: Page, stamp: number) {
  return page.evaluate(
    async ([n, report, plan]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const as = (t: string) => async (method: string, path: string, body?: unknown) => {
        const r = await fetch(`/api${path}`, {
          method,
          headers: { authorization: `Bearer ${t}`, 'x-api-version': '1', 'content-type': 'application/json' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        })
        if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`)
        return r.status === 204 ? {} : await r.json()
      }
      const me = as(s.access_token!)
      const p = (await me('GET', '/projects')).projects.find((x: { name: string }) => x.name === 'Website')
      const made = await me('POST', '/agents', { name: `Folder ${String(n).slice(-5)}`, project_ids: [p.id], reach: 'runner' })
      const agent = as(made.token)
      const t = await me('POST', `/projects/${p.id}/tasks`, { title: `Report ${n}`, assignee_ids: [made.agent_id] })
      await agent('POST', '/runner/hello', {
        machine: 'Mac',
        version: '0.1.0',
        clis: [{ name: 'claude', version: '2.1.332', path: '/usr/local/bin/claude', outdated: false, others: [] }],
        running: [],
      })
      const { run } = await agent('POST', '/runner/claim', { machine: 'Mac', cli: 'claude', cli_version: '2.1.332' })
      await agent('POST', `/runner/runs/${run.id}/steps`, { steps: [{ seq: 1, kind: 'text', title: 'Looking' }] })
      const first = await agent('POST', `/tasks/${t.id}/comments`, { body: report })
      const short = await me('POST', `/tasks/${t.id}/comments`, {
        body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Thanks' }] }] },
      })
      const last = await agent('POST', `/tasks/${t.id}/comments`, { body: report })
      const theirs = await agent('POST', `/projects/${p.id}/tasks`, { title: `Planned ${n}`, body: plan })
      const mine = await me('POST', `/projects/${p.id}/tasks`, { title: `Mine ${n}`, body: plan })
      return { run: run.id as string, first: first.id, short: short.id, last: last.id, theirs: theirs.id, mine: mine.id }
    },
    [stamp, long('Report'), long('Plan')] as const,
  )
}

const openTask = async (page: Page, title: string) => {
  await page.locator('[data-open-task]').filter({ hasText: title }).first().click()
}

test('a long comment shows its first lines and opens in place; the newest is whole; an agent’s opens its run', async ({ page }) => {
  await login(page)
  await openProject(page, 'Website')
  const stamp = Date.now()
  const s = await stage(page, stamp)
  await page.reload()
  await expect(page.getByTestId('tool-tasks')).toBeVisible({ timeout: 30_000 })

  const comment = (id: string) => page.locator(`[data-comment-id="${id}"]`)
  /* Folded from the first frame it is drawn in. */
  const heights = await drawnWhole(page, `[data-comment-id="${s.first}"]`, () => openTask(page, `Report ${stamp}`))
  expect(heights, `the comment changed height: ${heights.join(' → ')}`).toHaveLength(1)
  expect(heights[0]).toBeLessThan(400)

  await expect(comment(s.last).getByTestId('show-whole')).toHaveCount(0)
  expect((await comment(s.last).boundingBox())!.height).toBeGreaterThan(1500)
  await expect(comment(s.short).locator('[data-fold]')).toHaveCount(0)

  const all = comment(s.first).getByTestId('show-whole')
  await all.scrollIntoViewIfNeeded()
  const top = (await comment(s.first).boundingBox())!.y
  await all.click()
  expect((await comment(s.first).boundingBox())!.height).toBeGreaterThan(1500)
  expect((await comment(s.first).boundingBox())!.y, 'nothing above it moved').toBeCloseTo(top, 0)

  /* The run it was written in; a person's has none. */
  await expect(comment(s.short).getByTestId('comment-run')).toHaveCount(0)
  const link = comment(s.first).getByTestId('comment-run')
  await link.scrollIntoViewIfNeeded()
  await link.click()
  await expect(page.getByTestId('run-window')).toBeVisible()
  expect(new URL(page.url()).searchParams.get('run')).toBe(s.run)
  await page.goBack()
  await expect(page.getByTestId('run-window')).toHaveCount(0)

  /* Opened is remembered on this device — written to its disk once a
     second (`data/memory.ts`) — and folds again. */
  await page.waitForTimeout(1500)
  await page.reload()
  await expect(comment(s.first)).toBeVisible({ timeout: 30_000 })
  await comment(s.first).getByTestId('show-less').click()
  await expect(comment(s.first).getByTestId('show-whole')).toBeVisible()
  expect((await comment(s.first).boundingBox())!.height).toBeLessThan(400)
})

test('a long description folds when an agent made the task, and opens under a caret; a person’s is whole', async ({ page }) => {
  await login(page)
  await openProject(page, 'Website')
  const stamp = Date.now()
  await stage(page, stamp)
  await page.reload()
  await expect(page.getByTestId('tool-tasks')).toBeVisible({ timeout: 30_000 })

  await openTask(page, `Planned ${stamp}`)
  const fold = page.locator('[data-fold]').filter({ has: page.getByTestId('task-body') })
  await expect(fold).toHaveAttribute('data-fold', 'shut')
  expect((await fold.boundingBox())!.height).toBeLessThan(300)
  await fold.getByText('Plan line 3', { exact: true }).click()
  await expect(fold).toHaveAttribute('data-fold', 'open')
  await page.goBack()

  await openTask(page, `Mine ${stamp}`)
  await expect(page.getByTestId('task-body')).toContainText('Plan line 80')
  await expect(page.getByTestId('show-whole')).toHaveCount(0)
})
