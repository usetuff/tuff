import { test, expect, type Page } from '@playwright/test'
import { add, drawnWhole, login, make, openProject, viewAnswers } from './helpers.js'

/*
 * A parent's sub-tasks fold in the list.
 */

async function api(page: Page) {
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('session')!).access_token as string)
  return { authorization: `Bearer ${token}`, 'x-api-version': '1', 'content-type': 'application/json' }
}

/** Puts sub-tasks under the named tasks of a project, through the API. */
async function under(page: Page, project: string, parts: Record<string, string[]>) {
  const h = await api(page)
  const ids = await page.evaluate(
    async ([hh, wanted]) => {
      const projects = (await (await fetch('/api/projects', { headers: hh })).json()) as { projects: { id: string; name: string }[] }
      const p = projects.projects.find((x) => x.name === wanted)!
      const read = (await (await fetch(`/api/projects/${p.id}/tasks`, { headers: hh })).json()) as {
        tasks: { id: string; title: string }[]
      }
      return { project: p.id, tasks: Object.fromEntries(read.tasks.map((t) => [t.title, t.id])) }
    },
    [h, project] as const,
  )
  for (const [parent, titles] of Object.entries(parts)) {
    for (const title of titles) {
      const r = await page.request.post(`/api/projects/${ids.project}/tasks`, {
        headers: h,
        data: { title, parent_id: ids.tasks[parent] },
      })
      expect(r.ok()).toBe(true)
    }
  }
}

const lit = (page: Page) => page.locator('[data-task][data-lit] [data-open-task]')

test('a task’s sub-tasks fold by its arrow and by the View menu, and stay folded on this device', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await login(page)
  const stamp = Date.now()
  const name = `Folding ${stamp}`
  const [alpha, bravo, charlie] = [`Alpha ${stamp}`, `Bravo ${stamp}`, `Charlie ${stamp}`]
  await add(page, 'new-project', name)
  await openProject(page, name)
  await page.getByTestId('tool-tasks').click()
  await make(page, page.getByTestId('create-new-task'), charlie, bravo, alpha)
  await under(page, name, { [alpha]: [`A1 ${stamp}`, `A2 ${stamp}`], [bravo]: [`B1 ${stamp}`] })
  await page.reload()

  const parts = page.locator('[data-task][data-part]')
  await expect(parts).toHaveCount(3, { timeout: 20_000 })
  const row = (title: string) => page.locator('[data-task]:not([data-part])').filter({ hasText: title })
  const arrow = (title: string) => row(title).locator('[data-parts-fold]')

  // An arrow on a parent, none on a task with nothing under it.
  await expect(arrow(alpha)).toHaveAttribute('aria-expanded', 'true')
  await expect(arrow(charlie)).toHaveCount(0)

  /* Folded by its arrow: its parts go, its count stays, and nothing on its
     own row moves — not the title, not the arrow, not the row's height. */
  const before = {
    row: (await row(alpha).boundingBox())!,
    title: (await row(alpha).locator('[data-open-task]').boundingBox())!,
    arrow: (await arrow(alpha).boundingBox())!,
  }
  /* Pressed at the top of the margin, not on the glyph: the whole margin
     is the target. */
  await arrow(alpha).click({ position: { x: 8, y: 4 } })
  await expect(arrow(alpha)).toHaveAttribute('aria-expanded', 'false')
  await expect(parts.filter({ hasText: `A1 ${stamp}` })).toHaveCount(0)
  await expect(parts).toHaveCount(1)
  await expect(row(alpha).locator('[data-parts]')).toHaveText('0/2')
  const after = {
    row: (await row(alpha).boundingBox())!,
    title: (await row(alpha).locator('[data-open-task]').boundingBox())!,
    arrow: (await arrow(alpha).boundingBox())!,
  }
  expect(after.row.height).toBe(before.row.height)
  expect(after.title.x).toBe(before.title.x)
  expect(after.arrow).toEqual(before.arrow)
  // The press folded; it did not open the task.
  await expect(page.getByTestId('task-title')).toHaveCount(0)
  await arrow(alpha).click()
  await expect(parts).toHaveCount(3)

  /*
   * The keyboard: ← folds the parent the cursor is on and → opens it; a
   * folded sub-task is not walked; ← on a sub-task goes up to its parent.
   */
  await page.mouse.move(2, 2)
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('j')
    if ((await lit(page).textContent()) === bravo) break
  }
  await expect(lit(page)).toHaveText(bravo)
  await page.keyboard.press('ArrowLeft')
  await expect(arrow(bravo)).toHaveAttribute('aria-expanded', 'false')
  await expect(lit(page)).toHaveText(bravo)
  await page.keyboard.press('j')
  await expect(lit(page)).not.toHaveText(`B1 ${stamp}`)
  await page.keyboard.press('k')
  await expect(lit(page)).toHaveText(bravo)
  await page.keyboard.press('ArrowRight')
  await expect(arrow(bravo)).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('j')
  await expect(lit(page)).toHaveText(`B1 ${stamp}`)
  await page.keyboard.press('ArrowLeft')
  await expect(lit(page)).toHaveText(bravo)
  await expect(arrow(bravo)).toHaveAttribute('aria-expanded', 'true')

  /* The View menu: Collapse all, drawn whole when the panel opens, and on
     the mark and Reset like any answer off the default. */
  await page.keyboard.press('j')
  await expect(lit(page)).toHaveText(`B1 ${stamp}`)
  const panel = await drawnWhole(page, '[data-testid="view-panel"] [data-reads-down]', () => viewAnswers(page, true))
  expect(panel).toHaveLength(1)
  const choice = page.getByTestId('view-subtasks')
  await expect(choice).toBeVisible()
  await expect(page.locator('[data-view-changed]')).toHaveCount(0)
  /* Pressed from the keyboard with the cursor on a sub-task: the cursor
     goes to its parent rather than to whatever row took its place. */
  await page.getByTestId('subtasks-folded').focus()
  await page.keyboard.press('Space')
  await expect(parts).toHaveCount(0)
  await expect(lit(page)).toHaveText(bravo)
  await expect(page.locator('[data-view-changed]')).toHaveCount(1)
  await expect(page.getByTestId('view-reset')).toBeVisible()

  // One parent opened by hand, then Collapse all again folds it too.
  await arrow(alpha).click()
  await expect(parts).toHaveCount(2)
  await page.getByTestId('subtasks-folded').click()
  await expect(parts).toHaveCount(0)

  /* Kept on this device, per project, and never in the address: a reload
     comes back folded, with one parent opened by hand still open. */
  await arrow(bravo).click()
  await expect(parts).toHaveCount(1)
  await expect(page).not.toHaveURL(/sub/)
  await page.reload()
  await expect(row(alpha)).toBeVisible({ timeout: 20_000 })
  await expect(arrow(alpha)).toHaveAttribute('aria-expanded', 'false')
  await expect(arrow(bravo)).toHaveAttribute('aria-expanded', 'true')
  await expect(parts).toHaveCount(1)

  // Reset brings every sub-task back.
  await viewAnswers(page, true)
  await page.getByTestId('view-reset').click()
  await expect(parts).toHaveCount(3)
  await expect(page.locator('[data-view-changed]')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('tasks-parts'))).not.toContain('folded')
})

test('folding works in another grouping, and the board has nothing to fold', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await login(page)
  const stamp = Date.now()
  const name = `Folding grouped ${stamp}`
  await add(page, 'new-project', name)
  await openProject(page, name)
  await page.getByTestId('tool-tasks').click()
  await make(page, page.getByTestId('create-new-task'), `Parent ${stamp}`)
  await under(page, name, { [`Parent ${stamp}`]: [`Child ${stamp}`] })
  await page.reload()
  const parts = page.locator('[data-task][data-part]')
  await expect(parts).toHaveCount(1, { timeout: 20_000 })

  await viewAnswers(page, true)
  await page.getByTestId('view-group').selectOption('priority')
  await expect(page).toHaveURL(/group=priority/)
  await page.locator('[data-parts-fold]').click()
  await expect(parts).toHaveCount(0)
  await page.getByTestId('subtasks-shown').click()
  await expect(parts).toHaveCount(1)

  // The board draws no sub-tasks, so its menu does not offer to fold them.
  await page.getByTestId('view-board').click()
  await expect(page.locator('[data-card]')).toHaveCount(1, { timeout: 15_000 })
  await viewAnswers(page, true)
  await expect(page.getByTestId('view-subtasks')).toHaveCount(0)
})

/*
 * A band's own menu folds the sub-tasks in that band and leaves the others
 * as they were.
 */
test('a list’s menu folds its own sub-tasks, leaves the other lists open, and stays so on this device', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await login(page)
  const stamp = Date.now()
  const name = `Folding lists ${stamp}`
  const [first, second, loner] = [`First ${stamp}`, `Second ${stamp}`, `Loner ${stamp}`]
  await add(page, 'new-project', name)
  await openProject(page, name)
  await page.getByTestId('tool-tasks').click()

  /* Two parents in the project's first two lists, and a task with nothing
     under it in the third, through the API. */
  const h = await api(page)
  const { project, lists } = await page.evaluate(
    async ([hh, wanted]) => {
      const projects = (await (await fetch('/api/projects', { headers: hh })).json()) as { projects: { id: string; name: string }[] }
      const p = projects.projects.find((x) => x.name === wanted)!
      const read = (await (await fetch(`/api/projects/${p.id}/lists`, { headers: hh })).json()) as { lists: { id: string; name: string }[] }
      return { project: p.id, lists: read.lists }
    },
    [h, name] as const,
  )
  expect(lists.length).toBeGreaterThanOrEqual(3)
  const made = async (title: string, more: Record<string, string>) => {
    const r = await page.request.post(`/api/projects/${project}/tasks`, { headers: h, data: { title, ...more } })
    expect(r.ok()).toBe(true)
    return ((await r.json()) as { id: string }).id
  }
  const one = await made(first, { list_id: lists[0]!.id })
  const two = await made(second, { list_id: lists[1]!.id })
  await made(loner, { list_id: lists[2]!.id })
  for (const [parent, tag] of [
    [one, 'F'],
    [two, 'S'],
  ] as const) {
    for (const n of [1, 2]) await made(`${tag}${n} ${stamp}`, { parent_id: parent })
  }
  await page.reload()

  const parts = page.locator('[data-task][data-part]')
  await expect(parts).toHaveCount(4, { timeout: 20_000 })
  const block = (said: string) => page.locator('[data-band-block]').filter({ has: page.locator('[data-band]', { hasText: said }) })
  const menu = (said: string) => block(said).locator('[data-testid^="band-menu-"]')
  const firstList = lists[0]!.name
  const secondList = lists[1]!.name
  const thirdList = lists[2]!.name

  // A menu on the lists with sub-tasks, none on the list without.
  await expect(menu(firstList)).toHaveCount(1)
  await expect(menu(secondList)).toHaveCount(1)
  await expect(menu(thirdList)).toHaveCount(0)

  /* Shown under the pointer and nothing on the strip moves for it: the
     name stays where it was. */
  const strip = block(firstList).locator('[data-band]')
  const nameBefore = (await strip.locator('[data-band-fold]').boundingBox())!
  await strip.hover()
  await expect(menu(firstList).locator('[data-band-reveal]')).toHaveCSS('opacity', '1')
  expect(await strip.locator('[data-band-fold]').boundingBox()).toEqual(nameBefore)

  // Collapse in the first list: its parts go, the second list's stay.
  await menu(firstList).click()
  const item = page.getByTestId('band-subtasks')
  await expect(item).toHaveText(/Collapse sub-tasks/)
  await item.click()
  await expect(block(firstList).locator('[data-task][data-part]')).toHaveCount(0)
  await expect(block(secondList).locator('[data-task][data-part]')).toHaveCount(2)
  await expect(block(firstList).locator('[data-parts-fold]')).toHaveAttribute('aria-expanded', 'false')
  // Not a change to the view: no mark on the View button.
  await expect(page.locator('[data-view-changed]')).toHaveCount(0)

  // The menu now offers the other answer.
  await menu(firstList).click()
  await expect(item).toHaveText(/Expand sub-tasks/)
  await page.keyboard.press('Escape')

  /* An arrow turns one parent away from its list's answer; the list's menu
     turns it back with the rest. */
  await block(firstList).locator('[data-parts-fold]').click()
  await expect(block(firstList).locator('[data-task][data-part]')).toHaveCount(2)
  await menu(firstList).click()
  await expect(item).toHaveText(/Collapse sub-tasks/)
  await item.click()
  await expect(block(firstList).locator('[data-task][data-part]')).toHaveCount(0)

  // Kept on this device: a reload comes back with the first list folded and the second open.
  await expect(page).not.toHaveURL(/sub/)
  await page.reload()
  await expect(block(secondList).locator('[data-task][data-part]')).toHaveCount(2, { timeout: 20_000 })
  await expect(block(firstList).locator('[data-task][data-part]')).toHaveCount(0)

  /* A sub-task made in the folded list later is folded with it: the list
     keeps its answer, it did not only press every arrow it had. */
  const late = await made(`Late ${stamp}`, { list_id: lists[0]!.id })
  await made(`L1 ${stamp}`, { parent_id: late })
  await page.reload()
  await expect(block(firstList).locator('[data-task]:not([data-part])')).toHaveCount(2, { timeout: 20_000 })
  await expect(block(firstList).locator('[data-task][data-part]')).toHaveCount(0)
  await expect(block(secondList).locator('[data-task][data-part]')).toHaveCount(2)

  // Expand all in the View menu puts every list back open.
  await viewAnswers(page, true)
  await page.getByTestId('subtasks-shown').click()
  await expect(parts).toHaveCount(5)
  // And the project is forgotten rather than kept as the default.
  const kept = await page.evaluate(() => localStorage.getItem('tasks-parts'))
  expect((JSON.parse(kept ?? '{}') as Record<string, unknown>)[project]).toBeUndefined()
})
