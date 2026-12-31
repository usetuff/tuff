import { test, expect, type Page } from '@playwright/test'
import { drawnWhole, login, viewAnswers, joinsByLink } from './helpers.js'

/**
 * Events. Made from days drawn on a project's
 * calendar, as an event rather than a task, and from its window with its
 * times; drawn in Month, Week and Agenda and on My Tasks' calendar for a
 * participant, its time leading its name; carried to another day keeping
 * its time, with ⌘Z; deleted from a right-click; and a participant told.
 */

type Staged = { ws: string; slug: string; project: string; me: string; today: string }
type J = Record<string, unknown>

/** A day so many days from today on this machine's calendar, as `YYYY-MM-DD`. */
function plus(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** A project of its own, in the signed-in person's studio. */
async function stage(page: Page): Promise<Staged> {
  const ws = new URL(page.url()).pathname.split('/')[1]!
  const made = await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const h = { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' }
    const me = ((await (await fetch('/api/me', { headers: h })).json()) as { actor: { id: string } }).actor.id
    const p = (await (
      await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ name: `Events ${Date.now() % 100000}` }) })
    ).json()) as { id: string; slug: string }
    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return { slug: p.slug, project: p.id, me, today }
  })
  return { ws, ...made }
}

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

/** An event made through the API, at a local clock time, the signed-in person on it. */
async function eventAt(page: Page, s: Staged, title: string, day: string, from: string, to: string, more: J = {}) {
  return page.evaluate(
    async ({ s, title, day, from, to, more }) => {
      const at = (d: string, t: string) => new Date(`${d}T${t}:00`).toISOString()
      const tok = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const r = await fetch(`/api/projects/${s.project}/events`, {
        method: 'POST',
        headers: { authorization: `Bearer ${tok.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        body: JSON.stringify({
          title,
          all_day: false,
          starts_at: at(day, from),
          ends_at: at(day, to),
          time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          participant_ids: [s.me],
          ...more,
        }),
      })
      return (await r.json()) as { id: string; number: number }
    },
    { s, title, day, from, to, more },
  )
}

async function cellAt(page: Page, iso: string): Promise<{ x: number; y: number }> {
  const cell = page.locator(`[data-cal-day="${iso}"]`)
  await cell.scrollIntoViewIfNeeded()
  const b = (await cell.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height - 12 }
}

async function carry(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 10, from.y + 4, { steps: 2 })
  await page.mouse.move(to.x, to.y, { steps: 12 })
  await page.mouse.up()
}

const scale = (page: Page, project: string, s: 'month' | 'week' | 'agenda') =>
  page.evaluate(({ project, s }) => localStorage.setItem(`calendar-scale:${project}`, s), { project, s })

test('days drawn on the calendar become an event by its tab; one day drawn, with its times, from the window', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await scale(page, s.project, 'month')
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  await expect(page.locator(`[data-cal-day="${s.today}"]`)).toBeVisible()

  /* Three days drawn: on the Calendar tab the window opens on Event, with
     Task beside it. */
  const from = plus(s.today, 2)
  const to = plus(s.today, 4)
  await carry(page, await cellAt(page, from), await cellAt(page, to))
  await expect(page.getByTestId('new-event')).toBeVisible()
  await expect(page.getByTestId('make-as-task')).toBeVisible()
  await page.getByTestId('new-title').fill('Offsite in Lyon')
  /* The name typed goes with it; days drawn are all day. */
  await expect(page.getByTestId('new-event')).toBeVisible()
  await expect(page.getByTestId('new-title')).toHaveValue('Offsite in Lyon')
  await expect(page.getByTestId('event-all-day-switch')).toBeChecked()
  await page.getByTestId('event-link-field').fill('javascript:alert(1)')
  await expect(page.getByTestId('make')).toBeDisabled()
  await page.getByTestId('event-link-field').fill('https://meet.example.com/lyon')
  await page.getByTestId('make').click()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  const drawn = await ask(page, `/projects/${s.project}/events?from=${from}&to=${to}`)
  const offsite = (drawn.events as J[]).find((e) => e.title === 'Offsite in Lyon')!
  expect({ all_day: offsite.all_day, starts_on: offsite.starts_on, ends_on: offsite.ends_on, link: offsite.link }).toEqual({
    all_day: true,
    starts_on: from,
    ends_on: to,
    link: 'https://meet.example.com/lyon',
  })
  await expect(page.locator(`[data-cal-event="${offsite.id}"]`).first()).toBeVisible()

  /* One day, from its + : made an event with its times in the window. */
  const day = plus(s.today, 6)
  await page.locator(`[data-cal-day="${day}"]`).hover()
  await page.locator(`[data-cal-add="${day}"]`).click()
  await page.getByTestId('make-as-event').click()
  await expect(page.getByTestId('event-all-day-switch')).not.toBeChecked()
  await page.getByTestId('new-title').fill('Call with Acme')
  await page.getByTestId('event-start-time').fill('19:30')
  await page.getByTestId('event-end-time').fill('20:15')
  await page.getByTestId('make').click()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  const one = await ask(page, `/projects/${s.project}/events?from=${day}&to=${day}`)
  const call = (one.events as J[]).find((e) => e.title === 'Call with Acme')!
  expect(new Date(call.starts_at as string).getHours()).toBe(19)
  expect(new Date(call.starts_at as string).getMinutes()).toBe(30)
  expect(new Date(call.ends_at as string).getMinutes()).toBe(15)
  /* Drawn with its time leading its name. */
  await expect(page.locator(`[data-cal-event="${call.id}"]`).first()).toContainText('19:30')
})

test('made after eleven at night, an event is in the hour ahead and not the day behind', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await scale(page, s.project, 'month')
  await page.clock.setFixedTime(new Date(`${s.today}T23:10:00`))
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  await page.locator(`[data-cal-day="${s.today}"]`).hover()
  await page.locator(`[data-cal-add="${s.today}"]`).click()
  await page.getByTestId('make-as-event').click()
  await page.getByTestId('new-title').fill('Night deploy')
  await page.getByTestId('make').click()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  const next = plus(s.today, 1)
  const all = await ask(page, `/projects/${s.project}/events?from=${s.today}&to=${plus(s.today, 2)}`)
  const made = (all.events as J[]).find((e) => e.title === 'Night deploy')!
  expect(new Date(made.starts_at as string).getTime()).toBe(new Date(`${next}T00:00:00`).getTime())
  expect(new Date(made.ends_at as string).getTime()).toBe(new Date(`${next}T01:00:00`).getTime())
})

test('an event is in Month, Week and Agenda, and on My Tasks for its participant', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  const made = await eventAt(page, s, 'Design review', plus(s.today, 1), '14:00', '15:00')

  for (const view of ['month', 'week'] as const) {
    await scale(page, s.project, view)
    await page.goto(`/${s.ws}/${s.slug}/calendar`)
    /* Tomorrow, from a Sunday, is next week in a week that starts on Monday:
       a press of the arrow away, not on the screen. */
    if (view === 'week' && new Date(`${s.today}T12:00:00`).getDay() === 0) await page.getByTestId('calendar-next').click()
    const bar = page.locator(`[data-cal-event="${made.id}"]`).first()
    await expect(bar).toBeVisible()
    await expect(bar).toHaveAttribute('data-kind', 'event')
    await expect(bar).toContainText('14:00')
    await expect(bar).toHaveAttribute('data-from', plus(s.today, 1))
  }
  await scale(page, s.project, 'agenda')
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  await expect(page.locator(`[data-cal-agenda-task][data-cal-event="${made.id}"]`)).toContainText('14:00 Design review')

  /* Pressed, its window opens at its address, with its times. */
  await page.locator(`[data-cal-agenda-task][data-cal-event="${made.id}"]`).click()
  await expect(page.getByTestId('new-event')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/events/${made.number}$`))
  await expect(page.getByTestId('event-start-time')).toHaveValue('14:00')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/${s.slug}/calendar$`))

  /* My Tasks' calendar, across every project. */
  await page.goto(`/${s.ws}/?view=calendar`)
  await expect(page.locator(`[data-cal-event="${made.id}"]`).first()).toBeVisible()
})

test('carried to another day it keeps its time, ⌘Z carries it back; a right-click deletes it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  const made = await eventAt(page, s, 'Stand-up', plus(s.today, 1), '09:30', '09:45')
  await scale(page, s.project, 'month')
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  const bar = page.locator(`[data-cal-event="${made.id}"]`).first()
  await expect(bar).toBeVisible()
  const b = (await bar.boundingBox())!
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && r.url().includes('/api/events/')) sent.push(r.postData() ?? '')
  })
  await carry(page, { x: b.x + 12, y: b.y + b.height / 2 }, await cellAt(page, plus(s.today, 3)))
  /* Its start on this machine's clock: the day, and the time kept. */
  const at = async () => {
    const r = await ask(page, `/events/${made.id}`)
    const d = new Date((r.event as { starts_at: string }).starts_at)
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return `${day} ${d.getHours()}:${d.getMinutes()}`
  }
  await expect.poll(at).toBe(`${plus(s.today, 3)} 9:30`)
  expect(sent.length).toBe(1)
  await expect(page.locator(`[data-cal-event="${made.id}"]`).first()).toHaveAttribute('data-from', plus(s.today, 3))

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(at).toBe(`${plus(s.today, 1)} 9:30`)

  /* A right-click offers Delete: gone at once, and from the server. */
  await page.locator(`[data-cal-event="${made.id}"]`).first().click({ button: 'right' })
  await page.getByTestId('calendar-delete-event').click()
  await expect(page.locator(`[data-cal-event="${made.id}"]`)).toHaveCount(0)
  await expect.poll(async () => (await ask(page, `/events/${made.id}`)).status).toBe(404)
  /* Undo puts it back. */
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await ask(page, `/events/${made.id}`)).status).toBe(200)
  await expect(page.locator(`[data-cal-event="${made.id}"]`).first()).toBeVisible()
})

test('a move is kept: after a reload the calendar and the window say the new days — timed, all day, and a repeat', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  const timed = await eventAt(page, s, 'Review', plus(s.today, 1), '10:00', '11:00')
  const allDay = await eventAt(page, s, 'Offsite', plus(s.today, 2), '00:00', '00:00', {
    all_day: true,
    starts_at: null,
    ends_at: null,
    starts_on: plus(s.today, 2),
    ends_on: plus(s.today, 2),
  })
  const weekly = await eventAt(page, s, 'Weekly', plus(s.today, 3), '09:00', '09:30', { repeat: { every: 'week' } })
  await scale(page, s.project, 'month')
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  const drag = async (id: string, to: string) => {
    /* The day's week in the middle of the grid: at the end of a month it is the
       bottom row, and a drag let go low in it scrolls a week on. */
    const top = () => page.locator('[data-calendar-grid]').evaluate((g) => g.scrollTop)
    await page.locator(`[data-cal-day="${to}"]`).evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await expect
      .poll(async () => {
        const was = await top()
        await page.waitForTimeout(200)
        return (await top()) === was
      })
      .toBe(true)
    /* Read ahead under the pointer first, as a hand on its way to it does. */
    const bar = page.locator(`[data-cal-event="${id}"]`).first()
    await bar.hover()
    await page.waitForTimeout(300)
    const b = (await bar.boundingBox())!
    await carry(page, { x: b.x + 12, y: b.y + b.height / 2 }, await cellAt(page, to))
  }
  await drag(timed.id, plus(s.today, 4))
  await drag(allDay.id, plus(s.today, 5))
  await drag(weekly.id, plus(s.today, 6))
  const stored = async () => {
    const one = async (id: string) => (await ask(page, `/events/${id}`)).event as J
    const local = (iso: string) => {
      const d = new Date(iso)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.getHours()}`
    }
    const [a, b, c] = [await one(timed.id), await one(allDay.id), await one(weekly.id)]
    return [local(a.starts_at as string), b.starts_on, local(c.starts_at as string)]
  }
  await expect.poll(stored).toEqual([`${plus(s.today, 4)} 10`, plus(s.today, 5), `${plus(s.today, 6)} 9`])
  /* Reloaded, the calendar draws them where they went. */
  await page.reload()
  await expect(page.locator(`[data-cal-event="${timed.id}"]`).first()).toHaveAttribute('data-from', plus(s.today, 4))
  await expect(page.locator(`[data-cal-event="${allDay.id}"]`).first()).toHaveAttribute('data-from', plus(s.today, 5))
  await expect(page.locator(`[data-cal-event="${weekly.id}"]`).first()).toHaveAttribute('data-from', plus(s.today, 6))
  /* And its window says the new day — not a copy read before the move, which put the old one back on Save. */
  await page.locator(`[data-cal-event="${timed.id}"]`).first().click()
  await expect(page.getByTestId('new-event')).toBeVisible()
  await expect(page.getByTestId('event-start-day')).toHaveAttribute('data-date', plus(s.today, 4))
  await page.getByTestId('make').click()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  await expect.poll(stored).toEqual([`${plus(s.today, 4)} 10`, plus(s.today, 5), `${plus(s.today, 6)} 9`])
})

test('Task and Event switch in one window, drawn whole; the people offered are the project’s; a saved link opens', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  await scale(page, s.project, 'month')
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  const day = plus(s.today, 8)
  await page.locator(`[data-cal-day="${day}"]`).hover()
  await page.locator(`[data-cal-add="${day}"]`).click()
  await expect(page.getByTestId('make-as-task')).toBeVisible()
  await page.getByTestId('new-title').fill('Kick-off')
  /* Arrived and still: its own opening is over before the switch is watched. */
  await expect.poll(() => page.locator('[data-dialog-panel]').evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
  /* The same window, its height never changing, no frame faded in again. */
  await page.evaluate(() => {
    const w = window as unknown as { panel: Element | null; faded: number[] }
    w.panel = document.querySelector('[data-dialog-panel]')
    w.faded = []
    const look = () => {
      const el = document.querySelector('[data-dialog-panel]')
      if (el) w.faded.push(Number(getComputedStyle(el).opacity))
      if (w.faded.length < 90) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  const heights = await drawnWhole(page, '[data-dialog-panel]', async () => {
    await page.getByTestId('make-as-event').click()
    await expect(page.getByTestId('new-event')).toBeVisible()
    await page.getByTestId('make-as-task').click()
    await page.getByTestId('make-as-event').click()
  })
  expect(heights.length, `drawn in pieces: ${heights.join(' → ')}`).toBe(1)
  const same = await page.evaluate(() => {
    const w = window as unknown as { panel: Element | null; faded: number[] }
    return { same: w.panel === document.querySelector('[data-dialog-panel]'), least: Math.min(...w.faded) }
  })
  expect(same.same).toBe(true)
  expect(same.least).toBe(1)
  await expect(page.getByTestId('new-title')).toHaveValue('Kick-off')

  /* Only who is on the project is offered: here, the one who made it. */
  const workspace = (await ask(page, '/people')).people as { actor_id: string }[]
  expect(workspace.length).toBeGreaterThan(1)
  await page.getByTestId('event-person-add').click()
  const offered = await page.locator('[data-who-pick]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-who-pick')))
  /* No "No one" row on an event: a chip's × takes a person off. */
  expect(offered).toEqual([s.me])
  await page.keyboard.press('Escape')

  await page.getByTestId('event-link-field').fill('https://meet.example.com/kick-off')
  await page.getByTestId('make').click()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  const list = await ask(page, `/projects/${s.project}/events?from=${day}&to=${day}`)
  const made = (list.events as J[]).find((e) => e.title === 'Kick-off')!

  /* Opened, the link is a link — a new tab — with a pencil to change it. */
  await page.locator(`[data-cal-event="${made.id}"]`).first().click()
  const link = page.getByTestId('event-link-open')
  await expect(link).toHaveAttribute('href', 'https://meet.example.com/kick-off')
  await expect(link).toHaveAttribute('target', '_blank')
  /* Drawn as its host, the whole address in its href. */
  await expect(link).toHaveText('meet.example.com')
  await expect(page.getByTestId('event-join')).toBeVisible()
  await page.getByTestId('event-link-edit').click()
  await expect(page.getByTestId('event-link-field')).toBeFocused()
  await page.getByTestId('event-link-field').fill('https://meet.example.com/kick-off-2')
  await page.getByTestId('make').click()
  await expect.poll(async () => ((await ask(page, `/events/${made.id}`)).event as J).link).toBe('https://meet.example.com/kick-off-2')
})

test('in a narrow week column a short event keeps its time and a long one keeps its name, never the time cut into it', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 800 })
  await login(page)
  const s = await stage(page)
  /* Nobody on them: My Tasks' calendar, run beside this, counts what is on
     the one signed in, and a day it crowds hides another test's event. */
  /* Two days on, in this week — or two days back from a Saturday or a
     Sunday, when two days on is next week and not on the screen. */
  const day = plus(s.today, (new Date(`${s.today}T12:00:00`).getDay() + 6) % 7 >= 5 ? -2 : 2)
  const short = await eventAt(page, s, 'Sync', day, '09:30', '09:45', { participant_ids: [] })
  const long = await eventAt(page, s, 'Quarterly planning with the whole client team', day, '11:00', '12:00', { participant_ids: [] })
  await scale(page, s.project, 'week')
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  const line = async (id: string) =>
    page
      .locator(`[data-cal-event="${id}"]`)
      .first()
      .evaluate((bar) => {
        const box = bar.getBoundingClientRect()
        const time = bar.querySelector<HTMLElement>('[data-cal-event-time]')!.getBoundingClientRect()
        const name = bar.querySelector<HTMLElement>('[data-cal-title-text]')!
        const n = name.getBoundingClientRect()
        return {
          width: Math.round(box.width),
          timeShown: time.top >= box.top - 0.5 && time.bottom <= box.bottom + 0.5 && time.width > 0,
          nameFirst: n.left <= time.left,
          cut: name.scrollWidth > name.clientWidth,
        }
      })
  await expect(page.locator(`[data-cal-event="${short.id}"]`).first()).toBeVisible()
  const a = await line(short.id)
  expect(a.width, 'a narrow week column').toBeLessThan(128)
  expect(a).toMatchObject({ timeShown: true, nameFirst: true, cut: false })
  const b = await line(long.id)
  expect(b).toMatchObject({ timeShown: false, nameFirst: true, cut: true })
})

test('the View panel’s Show: Events by default, with the tasks’ parts of the panel away; tasks or both, kept on the device', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  const made = await eventAt(page, s, 'Sync', plus(s.today, 1), '10:00', '10:30')
  const task = await ask(page, `/projects/${s.project}/tasks`, { title: 'Ship it', due_on: plus(s.today, 1) })
  await ask(page, `/projects/${s.project}/labels`, { name: 'Urgent' })
  await scale(page, s.project, 'month')
  await page.goto(`/${s.ws}/${s.slug}/calendar`)
  const ev = page.locator(`[data-cal-event="${made.id}"]`).first()
  const tk = page.locator(`[data-cal-task="${task.id as string}"]`).first()
  /* Events alone until somebody picks otherwise. */
  await expect(ev).toBeVisible()
  await expect(tk).toHaveCount(0)
  await viewAnswers(page, true)
  await expect(page.getByTestId('calendar-show-events')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('calendar-show-tasks')).toHaveAttribute('aria-pressed', 'false')
  /* What applies to tasks is not offered: no Status, Labels or Show on each task;
     the person filter is People. */
  await expect(page.getByTestId('view-status')).toHaveCount(0)
  await expect(page.getByTestId('view-labels')).toHaveCount(0)
  await expect(page.getByTestId('shows-id')).toBeHidden()
  await expect(page.getByTestId('view-panel')).toContainText('People')
  await expect(page.getByTestId('view-panel')).not.toContainText('Assigned to')
  /* Tasks switched on beside Events: the task comes, and so do the panel's parts for it. */
  await page.getByTestId('calendar-show-tasks').click()
  await expect(tk).toBeVisible()
  await expect(ev).toBeVisible()
  await expect(page.getByTestId('view-status')).toBeVisible()
  await expect(page.getByTestId('view-labels')).toBeVisible()
  await expect(page.getByTestId('shows-id')).toBeVisible()
  /* Events off: tasks alone. Then Tasks off too, the last one on: Events
     comes back on in its place — never nothing. */
  await page.getByTestId('calendar-show-events').click()
  await expect(ev).toHaveCount(0)
  await expect(tk).toBeVisible()
  await page.getByTestId('calendar-show-tasks').click()
  await expect(page.getByTestId('calendar-show-events')).toHaveAttribute('aria-pressed', 'true')
  await expect(tk).toHaveCount(0)
  await expect(ev).toBeVisible()
  await page.getByTestId('calendar-show-tasks').click()
  await page.getByTestId('calendar-show-events').click()
  await expect(ev).toHaveCount(0)
  await expect(tk).toBeVisible()
  /* Kept: a reload shows tasks alone still. */
  await page.reload()
  await expect(tk).toBeVisible()
  await expect(page.locator(`[data-cal-event="${made.id}"]`)).toHaveCount(0)
  await viewAnswers(page, true)
  await page.getByTestId('calendar-show-events').click()
  await expect(ev).toBeVisible()
  await expect(tk).toBeVisible()
})

test('a participant is told they were added to an event', async ({ page, browser }) => {
  test.setTimeout(120_000)
  await login(page)
  await page.goto('/')
  const stamp = Date.now()
  /* A workspace of its own, so nobody else's studio gains a person. */
  const made = await page.evaluate(async (n) => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const ask = (path: string, token: string, body?: unknown) =>
      fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }).then((r) => r.json())
    const ws = await ask('/api/workspaces', s.access_token, { name: `Meetings ${n}` })
    const me = await ask('/api/me', ws.access_token)
    const project = await ask('/api/projects', ws.access_token, { name: `Launch ${n}` })
    const into = (await ask('/api/invites', ws.access_token, { project_ids: [project.id] })).token as string
    return { session: ws, slug: me.workspace.slug as string, projectId: project.id as string, into }
  }, stamp)

  const them = await (await browser.newContext()).newPage()
  await joinsByLink(them, made.into, { name: `Ana ${stamp}`, email: `ana${stamp}@example.com`, password: 'correct-horse-battery-staple' })
  await expect(them.getByTestId('nav-my')).toBeVisible({ timeout: 20_000 })
  const themId = await them.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const r = await fetch('/api/me', { headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1' } })
    return ((await r.json()) as { actor: { id: string } }).actor.id
  })

  const tomorrow = new Date(Date.now() + 86_400_000)
  tomorrow.setHours(10, 0, 0, 0)
  const event = await page.evaluate(
    async ({ m, who, at }) => {
      const r = await fetch(`/api/projects/${m.projectId}/events`, {
        method: 'POST',
        headers: { authorization: `Bearer ${m.session.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Kick-off call',
          all_day: false,
          starts_at: at,
          ends_at: new Date(new Date(at).getTime() + 3_600_000).toISOString(),
          time_zone: 'UTC',
          participant_ids: [who],
        }),
      })
      return (await r.json()) as { id: string; number: number }
    },
    { m: made, who: themId, at: tomorrow.toISOString() },
  )
  expect(event.id).toBeTruthy()

  /* In their inbox: who did it and what, the event by its name. */
  await them.goto(`/${made.slug}/notifications`)
  const note = them.locator('[data-note-id]').filter({ hasText: 'Kick-off call' })
  await expect(note).toBeVisible({ timeout: 15_000 })
  await expect(note).toContainText('added you to an event')
  /* Pressed, it opens the event over its project's calendar. */
  await note.click()
  await expect(them.getByTestId('new-event')).toBeVisible()
  await expect(them).toHaveURL(new RegExp(`/events/${event.number}$`))
  await them.close()
})

/* Pictures for the task, light and dark, when asked for: `SHOTS_DIR=…`. */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS_DIR) return
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.waitForTimeout(300)
    await page.locator('[data-dialog-panel]').screenshot({ path: `${process.env.SHOTS_DIR}/${name}-${scheme}.png` })
  }
  await page.emulateMedia({ colorScheme: 'light' })
}

test('the reminder: ten minutes before unless chosen, chosen in the window and kept after a reload; an all-day one has its morning', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page)
  const made = await eventAt(page, s, 'Standup', plus(s.today, 2), '10:00', '10:30')
  const offsite = await eventAt(page, s, 'Offsite', plus(s.today, 3), '00:00', '00:00', {
    all_day: true,
    starts_at: null,
    ends_at: null,
    starts_on: plus(s.today, 3),
    ends_on: plus(s.today, 3),
  })
  await scale(page, s.project, 'month')
  await page.goto(`/${s.ws}/${s.slug}/calendar`)

  /* Opened whole, the reminder in it from the first frame. */
  const bar = page.locator(`[data-cal-event="${made.id}"]`).first()
  await bar.hover()
  await page.waitForTimeout(300)
  const heights = await drawnWhole(page, '[data-dialog-panel]', () => bar.click())
  expect(heights.length, `drawn in pieces: ${heights.join(' → ')}`).toBe(1)
  await expect(page.getByTestId('event-reminder-said')).toHaveText('10 minutes before')
  /* The choices a timed event has. */
  expect(await page.getByTestId('event-reminder-pick').locator('option').allTextContents()).toEqual([
    'None',
    'At start',
    '5 minutes before',
    '10 minutes before',
    '30 minutes before',
    '1 hour before',
    '1 day before',
  ])

  /* Chosen, the window keeps its height: one line's answer changed. */
  const chosen = await drawnWhole(page, '[data-dialog-panel]', () => page.getByTestId('event-reminder-pick').selectOption('30'))
  expect(chosen.length, `moved: ${chosen.join(' → ')}`).toBe(1)
  await expect(page.getByTestId('event-reminder-said')).toHaveText('30 minutes before')
  await shot(page, 'event-reminder')
  await page.getByTestId('make').click()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  await expect.poll(async () => ((await ask(page, `/events/${made.id}`)).event as J).reminder_minutes).toBe(30)

  /* Reloaded and opened again, it says what was chosen. */
  await page.reload()
  await page.locator(`[data-cal-event="${made.id}"]`).first().click()
  await expect(page.getByTestId('event-reminder-said')).toHaveText('30 minutes before')
  /* None, kept as none. */
  await page.getByTestId('event-reminder-pick').selectOption('none')
  await expect(page.getByTestId('event-reminder-said')).toHaveText('None')
  await page.getByTestId('make').click()
  await expect(page.getByTestId('new-event')).toHaveCount(0)
  await expect.poll(async () => ((await ask(page, `/events/${made.id}`)).event as J).reminder_minutes).toBe(null)

  /* An all-day one: its morning by default, and only its own choices. */
  await page.locator(`[data-cal-event="${offsite.id}"]`).first().click()
  await expect(page.getByTestId('event-reminder-said')).toHaveText('On the day (9:00)')
  expect(await page.getByTestId('event-reminder-pick').locator('option').allTextContents()).toEqual([
    'None',
    'On the day (9:00)',
    '1 day before (9:00)',
  ])
  await shot(page, 'event-reminder-all-day')
  /* All day turned off: ten minutes before, as the server would have it. */
  await page.getByTestId('event-all-day-switch').click()
  await expect(page.getByTestId('event-reminder-said')).toHaveText('10 minutes before')
})
