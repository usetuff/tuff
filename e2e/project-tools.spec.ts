import { test, expect, type Page } from '@playwright/test'
import { login, viewAnswers, joinsByLink } from './helpers.js'

/**
 * A project's tools, "Show"
 * and "The order of the tools".
 *
 * The Calendar turns on and off as the other four do, in Settings and when
 * the project is made, and the keys close up behind a tool turned off; a
 * project with the Calendar and no Tasks draws its events alone, and its +
 * makes an event with no Task tab; an event never shows a number. Whoever
 * may change the tools carries them into another order in the column and in
 * Settings, ⌘Z takes a move back, the keys follow, and somebody else on the
 * project sees the order and cannot carry anything.
 * `TOOLS_SHOTS` names a folder to keep pictures in.
 */
const SHOTS = process.env.TOOLS_SHOTS

type J = Record<string, any>

async function ask(page: Page, path: string, body?: unknown, method?: string): Promise<J & { status: number }> {
  return page.evaluate(
    async ({ path, body, method }) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const r = await fetch(`/api${path}`, {
        method: method ?? (body === undefined ? 'GET' : 'POST'),
        headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: r.status, ...((await r.json().catch(() => ({}))) as Record<string, unknown>) }
    },
    { path, body, method },
  )
}

/** A project of its own, in the signed-in person's studio. */
async function stage(page: Page, more: J = {}): Promise<{ ws: string; slug: string; project: string; today: string }> {
  const ws = new URL(page.url()).pathname.split('/')[1]!
  const p = await ask(page, '/projects', { name: `Tools ${Date.now() % 1_000_000}`, ...more })
  const d = new Date()
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return { ws, slug: p.slug as string, project: p.id as string, today }
}

/** The two tabs at the window's head, left to right. */
const tabOrder = (page: Page) =>
  page.locator('[data-testid="make-as-task"], [data-testid="make-as-event"]').evaluateAll((els) =>
    els
      .map((e) => ({ id: e.getAttribute('data-testid'), x: e.getBoundingClientRect().left }))
      .sort((a, b) => a.x - b.x)
      .map((e) => e.id),
  )

/** How far the View panel goes on under its last control, and the top's inset over its first. */
const panelInsets = (page: Page) =>
  page.getByTestId('view-panel').evaluate((panel) => {
    const box = panel.getBoundingClientRect()
    const shown = [...panel.querySelectorAll<HTMLElement>('button, [role="radio"], select, input')].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.height > 0 && r.width > 0
    })
    const last = Math.max(...shown.map((e) => e.getBoundingClientRect().bottom))
    return Math.round(box.bottom - last)
  })

const columnOrder = (page: Page) =>
  page.locator('[data-tools-column] [data-tool]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tool ?? ''))

/** Somewhere that takes no key and opens nothing, so the digits are the tabs'. */
const rest = (page: Page) => page.locator('main').click({ position: { x: 5, y: 5 } })

test('the Calendar is a switch in Settings: off, its tab goes and the keys close up; on, it is back in its place', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await page.goto(`/${s.ws}/${s.slug}/settings`)
  await expect(page.locator('[data-tool-switch]')).toHaveText(['Tasks', 'Chat', 'Calendar', 'Files', 'Announcements'])
  if (SHOTS)
    await page
      .locator('[data-tool-switch]')
      .first()
      .locator('xpath=ancestor::section[1]')
      .screenshot({ path: `${SHOTS}/ev5-tools.png` })

  await page.getByLabel('Calendar', { exact: true }).uncheck()
  await expect(page.getByTestId('tool-calendar')).toHaveCount(0)
  await expect.poll(async () => (await ask(page, `/projects/${s.project}`)).calendar).toBe(false)
  expect(await columnOrder(page)).toEqual(['tasks', 'messages', 'files', 'posts', 'activity', 'settings'])
  /* 3 is Files now: no hole where the Calendar was. */
  await rest(page)
  await page.keyboard.press('3')
  await expect(page).toHaveURL(new RegExp(`/${s.slug}/files`))
  /* An old link to it settles on the first tab. */
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  await expect(page).toHaveURL(new RegExp(`/${s.slug}/tasks`))

  await page.getByTestId('tool-settings').click()
  await page.getByLabel('Calendar', { exact: true }).check()
  await expect(page.getByTestId('tool-calendar')).toBeVisible()
  expect(await columnOrder(page)).toEqual(['tasks', 'messages', 'calendar', 'files', 'posts', 'activity', 'settings'])
  await expect.poll(async () => (await ask(page, `/projects/${s.project}`)).calendar).toBe(true)
})

test('a new project offers the five; made with the Calendar alone it opens on it, events only, and its + makes an event with no Task tab', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const name = `Meetings ${Date.now() % 1_000_000}`
  await page.getByTestId('create-new-project').click()
  for (const t of ['tasks', 'messages', 'calendar', 'files', 'posts']) {
    await expect(page.getByTestId(`new-tool-${t}`)).toBeVisible()
  }
  /* The Calendar alone: the other four off. */
  for (const t of ['tasks', 'messages', 'files', 'posts']) await page.getByTestId(`new-tool-${t}`).click()
  await page.getByTestId('new-title').fill(name)
  if (SHOTS) await page.locator('[data-dialog-panel]').screenshot({ path: `${SHOTS}/ev5-new-project.png` })
  await page.getByTestId('new-title').press('Enter')
  await expect(page.getByTestId('new-title')).toHaveCount(0, { timeout: 15_000 })
  const listed = ((await ask(page, '/projects')).projects as J[]).find((p) => p.name === name)!
  expect({ tools: listed.tools, calendar: listed.calendar }).toEqual({ tools: [], calendar: true })

  const ws = new URL(page.url()).pathname.split('/')[1]!
  await page.goto(`/${ws}/${listed.slug}`)
  await expect(page).toHaveURL(new RegExp(`/${listed.slug}/calendar$`))
  expect(await columnOrder(page)).toEqual(['calendar', 'activity', 'settings'])
  await expect(page.locator('[data-calendar-grid]')).toBeVisible()
  /* Nothing of the tasks: no Show, no Status, no tray — and the panel still
     closes as far under its last control as it does under the switches. */
  await viewAnswers(page, true)
  await expect(page.getByTestId('view-show')).toHaveCount(0)
  await expect(page.getByTestId('view-status')).toHaveCount(0)
  expect(await panelInsets(page)).toBe(BOTTOM)
  if (SHOTS) {
    for (const t of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: t })
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), t)
      await page.getByTestId('view-panel').screenshot({ path: `${SHOTS}/ev5-panel-no-tasks-${t}.png` })
    }
    await page.emulateMedia({ colorScheme: 'light' })
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
  }
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-cal-tray]')).toHaveCount(0)
  /* Its + makes an event, and there is no Task tab to choose. */
  await page.getByTestId('create-new-event').click()
  await expect(page.getByTestId('new-event')).toBeVisible()
  await expect(page.getByTestId('make-as-task')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  /* Its agenda, with nothing on it, says so with a drawing and offers the
     first event — not a dark panel with no word on it. */
  await page.getByTestId('calendar-agenda').click()
  await expect(page.locator('[data-cal-agenda] [data-empty="desk"]')).toBeVisible()
  await expect(page.locator('[data-cal-agenda]')).toContainText('Nothing on the calendar')
  if (SHOTS) {
    for (const t of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: t })
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), t)
      await page.locator('[data-cal-agenda]').screenshot({ path: `${SHOTS}/agenda-empty-${t}.png` })
    }
    await page.emulateMedia({ colorScheme: 'light' })
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
  }
  await page.getByTestId('agenda-first').click()
  await expect(page.getByTestId('new-event')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('calendar-month').click()

  /* And a project made with every tool but the Calendar has no Calendar tab. */
  const none = await ask(page, '/projects', { name: `No calendar ${Date.now() % 1_000_000}`, calendar: false })
  await page.goto(`/${ws}/${none.slug as string}/tasks`)
  await expect(page.getByTestId('tool-tasks')).toBeVisible()
  await expect(page.getByTestId('tool-calendar')).toHaveCount(0)
})

test('on the Calendar tab the + opens on Event, with Task beside it; on the Tasks tab it opens on Task', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  await page.getByTestId('create-new-event').click()
  await expect(page.getByTestId('new-event')).toBeVisible()
  await expect(page.getByTestId('make-as-task')).toBeVisible()
  /* The default first: Event | Task. */
  expect(await tabOrder(page)).toEqual(['make-as-event', 'make-as-task'])
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('new-title')).toHaveCount(0)
  await page.getByTestId('tool-tasks').click()
  await page.getByTestId('create-new-task').first().click()
  await expect(page.getByTestId('new-title')).toBeVisible()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  /* Where it offers Event at all, Task comes first. */
  if (await page.getByTestId('make-as-event').count()) expect(await tabOrder(page)).toEqual(['make-as-task', 'make-as-event'])
  await page.keyboard.press('Escape')
  /* The top bar's ✎ opens on Task too. */
  await page.getByRole('button', { name: 'New task' }).first().click()
  await expect(page.getByTestId('new-title')).toBeVisible()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  if (await page.getByTestId('make-as-event').count()) expect(await tabOrder(page)).toEqual(['make-as-task', 'make-as-event'])
})

/* What the View panel leaves under its last control in every Show state:
   sixteen, the inset of its sides — the author's ask. */
const BOTTOM = 16

test('the View panel closes as far under its last control in every Show state as under the switches', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  await viewAnswers(page, true)
  /* Events alone (the default), both, then tasks alone: Tasks on, Events off. */
  for (const [show, press] of [
    ['events', null],
    ['both', 'calendar-show-tasks'],
    ['tasks', 'calendar-show-events'],
  ] as const) {
    if (press) await page.getByTestId(press).click()
    await expect(page.getByTestId('calendar-show-tasks')).toHaveAttribute('aria-pressed', String(show !== 'events'))
    await expect(page.getByTestId('calendar-show-events')).toHaveAttribute('aria-pressed', String(show !== 'tasks'))
    expect(await panelInsets(page), show).toBe(BOTTOM)
    if (SHOTS) {
      for (const t of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: t })
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), t)
        await page.getByTestId('view-panel').screenshot({ path: `${SHOTS}/ev5-panel-${show}-${t}.png` })
      }
      await page.evaluate(() => document.documentElement.removeAttribute('data-theme'))
      await page.emulateMedia({ colorScheme: 'light' })
    }
  }
})

test('an event never shows a number with Task number on — in the month, the agenda and a phone’s rows', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  const at = (t: string) => new Date(`${s.today}T${t}:00`).toISOString()
  const ev = await ask(page, `/projects/${s.project}/events`, {
    title: 'Standup',
    all_day: false,
    starts_at: at('09:00'),
    ends_at: at('09:15'),
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  })
  const task = await ask(page, `/projects/${s.project}/tasks`, { title: 'Ship it', due_on: s.today })
  const key = (await ask(page, `/projects/${s.project}`)).key as string
  await page.evaluate(
    ({ p }) => {
      localStorage.setItem(`calendar-show:${p}`, 'both')
      localStorage.setItem(`calendar-scale:${p}`, 'month')
    },
    { p: s.project },
  )
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  await viewAnswers(page, true)
  await page.getByTestId('shows-id').click()
  await page.keyboard.press('Escape')
  const evBar = page.locator(`[data-cal-event="${ev.id as string}"]`).first()
  await expect(page.locator(`[data-cal-task="${task.id as string}"]`).first()).toContainText(`${key}-${task.number as number}`)
  await expect(evBar).toContainText('Standup')
  await expect(evBar).not.toContainText(`-${ev.number as number}`)

  await page.evaluate(({ p }) => localStorage.setItem(`calendar-scale:${p}`, 'agenda'), { p: s.project })
  await page.reload()
  await expect(page.locator(`[data-cal-event="${ev.id as string}"]`).first()).toContainText('Standup')
  await expect(page.locator(`[data-cal-event="${ev.id as string}"]`).first()).not.toContainText(`-${ev.number as number}`)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  const row = page.locator(`[data-cal-phone-day="${s.today}"]`)
  /* A phone's rows draw no numbers at all; the event's least of all. */
  await expect(row).toContainText('Standup')
  await expect(row).toContainText('Ship it')
  await expect(row).not.toContainText(`-${ev.number as number}`)
})

/**
 * What has a ground in a list of tools mid-carry: whether the travelling hover
 * light shows, which rows paint one (the lifted first), and whether any two of
 * those overlap.
 */
const grounds = (page: Page, within: string) =>
  page.evaluate((within) => {
    const box = document.querySelector(within)!
    const glow = [...box.querySelectorAll<HTMLElement>('[data-glow]')].some(
      (g) => Number(getComputedStyle(g).opacity) > 0 && g.offsetWidth > 0,
    )
    const rows = [...box.querySelectorAll<HTMLElement>('[data-lift]')].filter((r) => {
      const c = getComputedStyle(r).backgroundColor
      return c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent'
    })
    rows.sort((a, b) => Number(b.hasAttribute('data-lifted')) - Number(a.hasAttribute('data-lifted')))
    const rects = rows.map((r) => r.getBoundingClientRect())
    let overlap = false
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!
        const b = rects[j]!
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlap = true
      }
    return { glow, lit: rows.map((r) => r.dataset.lift ?? ''), overlap }
  }, within)

/** Carry one element onto another's place by the pointer, in steps, with a look in the middle. */
async function carry(page: Page, from: string, onto: string, mid?: () => Promise<void>) {
  const a = (await page.locator(from).boundingBox())!
  const b = (await page.locator(onto).boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 2, a.y + a.height / 2 + 8, { steps: 2 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 })
  if (mid) await mid()
  await page.mouse.up()
}

test('the tools carried into another order in the column: the others make room without moving the layout, the keys follow, ⌘Z takes it back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await page.goto(`/${s.ws}/${s.slug}/tasks`)
  await expect(page.locator('[data-tools-column] [data-tool="files"]')).toBeVisible()
  /* Where each row is laid out, and the column's height: a carry moves
     them by transform alone, so neither changes while it travels. */
  const laid = () =>
    page.evaluate(() => ({
      tops: [...document.querySelectorAll<HTMLElement>('[data-tools-column] [data-tool]')].map((e) => e.offsetTop),
      height: document.querySelector<HTMLElement>('[data-tools-column] [data-panel]')!.offsetHeight,
    }))
  const before = await laid()
  await carry(page, '[data-tools-column] [data-tool="files"]', '[data-tools-column] [data-tool="tasks"]', async () => {
    await expect(page.locator('[data-tools-column] [data-lifted]')).toHaveAttribute('data-tool', 'files')
    /* Tasks has stepped down into the place it will have. */
    await expect
      .poll(() => page.locator('[data-tools-column] [data-tool="tasks"]').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m42))
      .toBeGreaterThan(0)
    expect(await laid()).toEqual(before)
    /* Grounds: no hover light anywhere in the column, the lifted row's own
       ground, the selected row's going with it — and no two overlapping
       once the others have slid into place. */
    await expect.poll(() => grounds(page, '[data-tools-column]')).toEqual({ glow: false, lit: ['files', 'tasks'], overlap: false })
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ev5-drag.png` })
  })
  await expect.poll(() => columnOrder(page)).toEqual(['files', 'tasks', 'messages', 'calendar', 'posts', 'activity', 'settings'])
  expect(await laid()).toEqual(before)
  await expect
    .poll(async () => (await ask(page, `/projects/${s.project}`)).tool_order)
    .toEqual(['files', 'tasks', 'messages', 'calendar', 'posts'])
  /* The press that carried it did not open it. */
  await expect(page).toHaveURL(new RegExp(`/${s.slug}/tasks`))
  /* The keys follow: 1 is Files now, 2 Tasks. */
  await rest(page)
  await page.keyboard.press('1')
  await expect(page).toHaveURL(new RegExp(`/${s.slug}/files`))
  await page.keyboard.press('2')
  await expect(page).toHaveURL(new RegExp(`/${s.slug}/tasks`))

  /* ⌘Z, while it is the last thing done there, takes it back with another request. */
  await carry(page, '[data-tools-column] [data-tool="posts"]', '[data-tools-column] [data-tool="tasks"]')
  await expect.poll(() => columnOrder(page)).toEqual(['files', 'posts', 'tasks', 'messages', 'calendar', 'activity', 'settings'])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => columnOrder(page)).toEqual(['files', 'tasks', 'messages', 'calendar', 'posts', 'activity', 'settings'])
  await expect
    .poll(async () => (await ask(page, `/projects/${s.project}`)).tool_order)
    .toEqual(['files', 'tasks', 'messages', 'calendar', 'posts'])
  /* Activity and Settings are not carried. */
  await carry(page, '[data-tools-column] [data-tool="settings"]', '[data-tools-column] [data-tool="files"]')
  await expect.poll(() => columnOrder(page)).toEqual(['files', 'tasks', 'messages', 'calendar', 'posts', 'activity', 'settings'])
})

test('folded into the sidebar the tools carry the same way: one ground for the lifted row, no hover light, hover back on the next move', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await page.goto(`/${s.ws}/${s.slug}/tasks`)
  await page.getByTestId('tools-fold').click()
  const side = (t: string) => `[data-fold-tools] [data-side-tool="${t}"]`
  await expect(page.locator(side('posts'))).toBeVisible()
  await page.waitForTimeout(400)
  await carry(page, side('posts'), side('messages'), async () => {
    await expect(page.locator('[data-fold-tools] [data-lifted]')).toHaveAttribute('data-side-tool', 'posts')
    await expect.poll(() => grounds(page, '[data-fold-tools]')).toEqual({ glow: false, lit: ['posts', 'tasks'], overlap: false })
    /* The sidebar's own light is out too, wherever the hand is. */
    const lit = await page.evaluate(() => {
      const folded = document.querySelector('[data-fold-tools]')
      return [...document.querySelectorAll<HTMLElement>('[data-glow]')].some(
        (g) => !!g.parentElement?.contains(folded) && Number(getComputedStyle(g).opacity) > 0,
      )
    })
    expect(lit).toBe(false)
  })
  await expect
    .poll(() =>
      page.locator('[data-fold-tools] [data-side-tool]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.sideTool)),
    )
    .toEqual(['tasks', 'posts', 'messages', 'calendar', 'files', 'activity', 'settings'])
  /* Laid down, nothing lights until the hand moves; then it does. */
  await expect(page.locator('[data-lift-settling]')).toHaveCount(1)
  await page.mouse.move(5, 5)
  await expect(page.locator('[data-lift-settling]')).toHaveCount(0)
})

test('the chips in Settings carry the order too, and a tool turned off keeps its place', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await page.goto(`/${s.ws}/${s.slug}/settings`)
  await page.getByLabel('Chat', { exact: true }).uncheck()
  await expect(page.getByTestId('tool-messages')).toHaveCount(0)
  const chip = (t: string) => `[data-tool-chips] [data-lift="${t}"]`
  await carry(page, chip('posts'), chip('tasks'))
  await expect(page.locator('[data-tool-switch]')).toHaveText(['Announcements', 'Tasks', 'Chat', 'Calendar', 'Files'])
  await expect
    .poll(async () => (await ask(page, `/projects/${s.project}`)).tool_order)
    .toEqual(['posts', 'tasks', 'messages', 'calendar', 'files'])
  /* The column follows, Chat off and still where it was among the five. */
  expect(await columnOrder(page)).toEqual(['posts', 'tasks', 'calendar', 'files', 'activity', 'settings'])
  await page.getByLabel('Chat', { exact: true }).check()
  await expect.poll(() => columnOrder(page)).toEqual(['posts', 'tasks', 'messages', 'calendar', 'files', 'activity', 'settings'])
})

test('somebody else on the project sees its order and cannot carry it', async ({ page, browser }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  await page.goto('/')
  const stamp = Date.now()
  /* A workspace of its own, so nobody else's studio gains a person. */
  const made = await page.evaluate(async (n) => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const ask = (path: string, token: string, body?: unknown, method?: string) =>
      fetch(path, {
        method: method ?? (body === undefined ? 'GET' : 'POST'),
        headers: { authorization: `Bearer ${token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }).then((r) => r.json())
    const ws = await ask('/api/workspaces', s.access_token, { name: `Order ${n}` })
    const me = await ask('/api/me', ws.access_token)
    const project = await ask('/api/projects', ws.access_token, { name: `Launch ${n}` })
    await ask(`/api/projects/${project.id}`, ws.access_token, { tool_order: ['messages', 'tasks', 'calendar', 'files', 'posts'] }, 'PATCH')
    const into = (await ask('/api/invites', ws.access_token, { project_ids: [project.id] })).token as string
    return { slug: me.workspace.slug as string, project: project.slug as string, into }
  }, stamp)

  const them = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await joinsByLink(them, made.into, { name: `Ana ${stamp}`, email: `ana${stamp}@example.com`, password: 'correct-horse-battery-staple' })
  await expect(them.getByTestId('nav-my')).toBeVisible({ timeout: 20_000 })
  await them.goto(`/${made.slug}/${made.project}/tasks`)
  await expect(them.locator('[data-tools-column] [data-tool="tasks"]')).toBeVisible()
  expect((await columnOrder(them)).slice(0, 5)).toEqual(['messages', 'tasks', 'calendar', 'files', 'posts'])
  await carry(them, '[data-tools-column] [data-tool="files"]', '[data-tools-column] [data-tool="messages"]', async () => {
    await expect(them.locator('[data-lifted]')).toHaveCount(0)
  })
  expect((await columnOrder(them)).slice(0, 5)).toEqual(['messages', 'tasks', 'calendar', 'files', 'posts'])
  /* Nothing was sent: the project's order is as the owner left it. */
  await expect(them).toHaveURL(/\/tasks/)
  await them.context().close()
})
