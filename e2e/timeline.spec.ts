import { test, expect, type Page, type Locator } from '@playwright/test'
import { login, drawnWhole, make, viewAnswers } from './helpers.js'

/**
 * The timeline. A third drawing beside List and
 * Board, on a desk: each task with a date is a bar on a scale of days, from
 * its start to its due date, with today in the middle; a task with a due
 * date only is a diamond. Dragging a bar moves both dates in one request,
 * dragging its right end moves the due date alone, and ⌘Z puts it back. A
 * blocker and the task it blocks are joined by an arrow. Every list is a
 * band, an empty one too, and every task a row in it: on a row with no
 * dates a drag draws a bar, both dates in one request, a click gives the
 * day as its due date alone, ⌘Z takes it back, and the + on a band's
 * head makes a task in that list.
 * `TIMELINE_SHOTS` names a folder to keep pictures in.
 */
const SHOTS = process.env.TIMELINE_SHOTS

type Staged = {
  ws: string
  slug: string
  project: string
  today: string
  tasks: Record<'brief' | 'launch' | 'review' | 'loose' | 'other' | 'far', { id: string; number: number; title: string }>
}

/** A project of its own, three dated tasks, one waiting on another, and one with no dates. */
async function stage(page: Page, n: number): Promise<Staged> {
  const ws = new URL(page.url()).pathname.split('/')[1]!
  const made = await page.evaluate(async (n) => {
    const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const h = { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' }
    /* Days on this machine's calendar, as the timeline reads them. */
    const day = (by: number) => {
      const d = new Date()
      d.setDate(d.getDate() + by)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    const p = (await (
      await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ name: `Timeline ${n}` }) })
    ).json()) as {
      id: string
      slug: string
    }
    /* Some of them in lists of their own colour, as a project has them. */
    const { lists } = (await (await fetch(`/api/projects/${p.id}/lists`, { headers: h })).json()) as {
      lists: { id: string; icon: string }[]
    }
    const doing = lists.find((l) => l.icon === 'doing')?.id
    const done = lists.find((l) => l.icon === 'done')?.id
    const make = async (title: string, dates: Record<string, string | undefined>) => {
      const t = await fetch(`/api/projects/${p.id}/tasks`, { method: 'POST', headers: h, body: JSON.stringify({ title, ...dates }) })
      const { id, number } = (await t.json()) as { id: string; number: number }
      return { id, number, title }
    }
    const brief = await make(`Write the brief ${n}`, { starts_on: day(-1), due_on: day(3), ...(done ? { list_id: done } : {}) })
    const launch = await make(`Launch ${n}`, { due_on: day(6) })
    const review = await make(`Review the copy ${n}`, { starts_on: day(1), due_on: day(4), ...(doing ? { list_id: doing } : {}) })
    const loose = await make(`Pick a name ${n}`, {})
    const other = await make(`Book the venue ${n}`, {})
    /* Due three days ago and not done: late. */
    await make(`Send the invoice ${n}`, { due_on: day(-3) })
    /* Dated well past the window's right edge. */
    const far = await make(`Plan the spring ${n}`, { starts_on: day(80), due_on: day(82) })
    const blocked = await fetch(`/api/tasks/${launch.id}/blocked-by`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ task_id: brief.id }),
    })
    if (!blocked.ok) return { error: `blocked-by ${blocked.status}` }
    return { slug: p.slug, project: p.id, today: day(0), tasks: { brief, launch, review, loose, other, far } }
  }, n)
  if ('error' in made) throw new Error(String(made.error))
  return { ws, ...made }
}

/** A task's two dates as the server has them. */
async function datesOf(page: Page, id: string): Promise<{ starts_on: string | null; due_on: string | null }> {
  return page.evaluate(async (id) => {
    const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const r = await fetch(`/api/tasks/${id}`, { headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1' } })
    const { task } = (await r.json()) as { task: { starts_on: string | null; due_on: string | null } }
    return { starts_on: task.starts_on, due_on: task.due_on }
  }, id)
}

/** How wide the names column is: from the scale's left edge to the middle of its handle. */
async function namesWidth(page: Page): Promise<number> {
  const edge = (await page.locator('[data-resizer="Width of the task names"]').boundingBox())!
  const scroller = (await page.locator('[data-timeline-scroll]').boundingBox())!
  return Math.round(edge.x + edge.width / 2 - scroller.x)
}

/** A day so many days on from another, as `YYYY-MM-DD`. */
function plus(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Pull from a point by so many pixels, by the pointer, in steps. */
async function pull(page: Page, x: number, y: number, by: number, hold?: () => Promise<void>) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + Math.sign(by) * 10, y, { steps: 2 })
  await page.mouse.move(x + by, y, { steps: 12 })
  if (hold) await hold()
  await page.mouse.up()
}

const bar = (page: Page, id: string): Locator => page.locator(`[data-bar="${id}"]`)

test('the timeline opens whole with today in the middle; bars move by days, ⌘Z puts them back', async ({ page }) => {
  await login(page)
  const s = await stage(page, Date.now())
  const { brief, launch, review } = s.tasks

  /* Opened from the list by the third segment, whole: the scale's height
     never changes once it is drawn. */
  await page.goto(`/${s.ws}/${s.slug}/tasks`)
  await expect(page.getByTestId('view-timeline')).toBeVisible()
  const heights = await drawnWhole(page, '[data-timeline-scroll] > div', async () => {
    await page.getByTestId('view-timeline').click()
  })
  expect(heights.length, `drawn in pieces: ${heights.join(' → ')}`).toBe(1)
  await expect(page).toHaveURL(/view=timeline/)

  /* Today in the middle of the scale. */
  const scroller = (await page.locator('[data-timeline-scroll]').boundingBox())!
  const centre = (await page.getByTestId('timeline-today-line').boundingBox())!
  const middle = scroller.x + 360 + (scroller.width - 360) / 2
  expect(Math.abs(centre.x + centre.width / 2 - middle)).toBeLessThan(32)

  /* The month's name is held at the scale's left edge by the compositor
     while its month goes by: scrolled 2000 pixels in 60 steps, it does not
     move by half a pixel until its month's end pushes it out. */
  const held = await page.evaluate(async () => {
    const el = document.querySelector('[data-timeline-scroll]') as HTMLElement
    const edge = el.getBoundingClientRect().left + 360
    const lefts: number[] = []
    for (let i = 0; i < 60; i++) {
      el.scrollLeft += 2000 / 60
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      for (const month of document.querySelectorAll<HTMLElement>('[data-month]')) {
        const box = month.getBoundingClientRect()
        const name = month.querySelector<HTMLElement>('[data-month-name]')!.getBoundingClientRect()
        /* Its month spans the edge, with room for its name: it is the one held. */
        if (box.left < edge && box.right > edge + name.width + 8) lefts.push(name.left)
      }
    }
    el.scrollLeft -= 2000
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return lefts
  })
  expect(held.length).toBeGreaterThan(20)
  expect(Math.max(...held) - Math.min(...held)).toBeLessThanOrEqual(0.5)

  /* The block's foot is round only at the end of the rows: above it the
     block goes on past the window's edge. */
  const foot = () =>
    page.locator('[data-timeline-scroll]').evaluate((el) => ({
      more: Math.ceil(el.scrollTop + el.clientHeight) < el.scrollHeight - 2,
      radius: getComputedStyle(el).borderBottomLeftRadius,
    }))
  await page.locator('[data-timeline-scroll]').evaluate((el) => {
    el.scrollTop = 0
  })
  await expect
    .poll(async () => {
      const f = await foot()
      return f.more ? f.radius === '0px' : f.radius !== '0px'
    })
    .toBe(true)
  /* At the end — scrolled there again each time, since rows a band reads
     on as its end comes near make the end further. */
  await expect
    .poll(async () => {
      await page.locator('[data-timeline-scroll]').evaluate((el) => {
        el.scrollTop = el.scrollHeight
      })
      await page.waitForTimeout(100)
      const f = await foot()
      return !f.more && f.radius !== '0px'
    })
    .toBe(true)

  /* A task dated off the window has a mark at that edge, with its day; pressed,
     it brings the bar into view. */
  const away = page.locator(`[data-timeline-row="${s.tasks.far.id}"] [data-away="right"]`)
  await expect(away).toBeVisible()
  await expect(away).toContainText(new Date(`${plus(s.today, 80)}T12:00:00`).getDate().toString())
  await away.click()
  await expect(page.locator(`[data-bar="${s.tasks.far.id}"]`)).toBeInViewport({ timeout: 5_000 })
  await expect(away).toHaveCount(0)
  /* And back to today for what follows: the Today in the View panel,
     waited on until the scroll has come to rest. */
  await viewAnswers(page, true)
  await page.getByTestId('timeline-today').click()
  await viewAnswers(page, false)
  let at = -1
  await expect
    .poll(async () => {
      const x = (await page.getByTestId('timeline-today-line').boundingBox())?.x ?? -2
      const still = x === at
      at = x
      return still
    })
    .toBe(true)

  /* A due date only is a diamond; a start and a due date are a bar. */
  await expect(page.locator(`[data-bar="${launch.id}"][data-kind="diamond"]`)).toBeVisible()
  await expect(page.locator(`[data-bar="${brief.id}"][data-kind="bar"]`)).toBeVisible()

  /* The arrow from the blocker to the task it blocks. */
  await expect(page.locator(`[data-arrow="${brief.id}>${launch.id}"]`)).toHaveCount(1)

  if (SHOTS) await page.screenshot({ path: `${SHOTS}/timeline-weeks.png` })

  /* The body moves both dates, in one request, by whole days. */
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && r.url().includes(`/api/tasks/${brief.id}`)) sent.push(r.postData() ?? '')
  })
  await bar(page, brief.id).scrollIntoViewIfNeeded()
  const b = (await bar(page, brief.id).boundingBox())!
  await pull(page, b.x + b.width / 2, b.y + b.height / 2, 64, async () => {
    await expect(page.getByTestId('timeline-said')).toContainText('→')
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/timeline-drag.png` })
  })
  await expect.poll(() => datesOf(page, brief.id)).toEqual({ starts_on: plus(s.today, 1), due_on: plus(s.today, 5) })
  expect(sent.length).toBe(1)
  expect(JSON.parse(sent[0]!)).toEqual({ starts_on: plus(s.today, 1), due_on: plus(s.today, 5) })

  /* Its right end moves the due date alone — a day earlier, here, away
     from the scale's edge, which scrolls under a bar carried to it. */
  await bar(page, review.id).scrollIntoViewIfNeeded()
  /* Its bar in the middle of the days that show — clear of the names
     column on its left and of the edge that scrolls under a carried bar
     on its right. */
  const nameCol = await namesWidth(page)
  await page.locator('[data-timeline-scroll]').evaluate(
    (el, [id, names]) => {
      const b = el.querySelector(`[data-bar="${id}"]`)!.getBoundingClientRect()
      const box = el.getBoundingClientRect()
      el.scrollLeft += b.left + b.width / 2 - (box.left + names + (el.clientWidth - names) / 2)
    },
    [review.id, nameCol] as const,
  )
  await page.waitForTimeout(200)
  const r = (await bar(page, review.id).boundingBox())!
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2)
  await pull(page, r.x + r.width - 3, r.y + r.height / 2, -32, async () => {})
  await page.waitForTimeout(500)
  await expect.poll(() => datesOf(page, review.id)).toEqual({ starts_on: plus(s.today, 1), due_on: plus(s.today, 3) })
  await expect(bar(page, review.id)).toHaveAttribute('data-to', plus(s.today, 3))

  /* ⌘Z puts it back, with another request. */
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => datesOf(page, review.id)).toEqual({ starts_on: plus(s.today, 1), due_on: plus(s.today, 4) })
  await expect(bar(page, review.id)).toHaveAttribute('data-to', plus(s.today, 4))

  /* Months, chosen in the View panel: a day is eight pixels, and the bars
     are still there. */
  await viewAnswers(page, true)
  await page.getByTestId('timeline-months').click()
  await expect(bar(page, brief.id)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/timeline-months.png` })
  await page.getByTestId('timeline-weeks').click()
  /* Today, an action in the same panel, brings today back to the middle. */
  await page.getByTestId('timeline-today').click()
  await expect(page.getByTestId('timeline-today-line')).toBeInViewport()
  await viewAnswers(page, false)
})

/** The middle of a day so many days from today, on the scale. */
async function dayX(page: Page, from: number): Promise<number> {
  const line = (await page.getByTestId('timeline-today-line').boundingBox())!
  return line.x + line.width / 2 + from * 32
}

test('a start is drawn from the mark at the edge too, which has no year for a day the scale reaches, and a press on it shows the diamond', async ({
  page,
}) => {
  /* The last 27 December there was: the diamond is on 2 January. */
  const now = new Date()
  const year = now < new Date(`${now.getFullYear()}-12-28`) ? now.getFullYear() - 1 : now.getFullYear()
  await page.clock.install({ time: new Date(`${year}-12-27T12:00:00`) })
  await login(page)
  const s = await stage(page, Date.now())
  const { launch } = s.tasks
  await page.goto(`/${s.ws}/${s.slug}/tasks?view=timeline`)
  const away = page.locator(`[data-timeline-row="${launch.id}"] [data-away="right"]`)
  await expect(away).toHaveText('2 Jan')
  await expect(away).toHaveAttribute('title', new RegExp(`2 Jan ${year + 1}`))

  /* From the mark toward the diamond: the start is the day under the press. */
  const m = (await away.boundingBox())!
  const x = m.x + m.width / 2
  const y = m.y + m.height / 2
  const day = Math.floor((x - (await dayX(page, 0)) + 16) / 32)
  await page.mouse.move(x, y)
  await expect(page.getByTestId('timeline-ghost')).toHaveCount(0)
  await page.mouse.down()
  await page.mouse.move(x + 36, y, { steps: 4 })
  await expect(page.getByTestId('timeline-draft')).toBeVisible()
  await page.mouse.up()
  await expect.poll(() => datesOf(page, launch.id)).toEqual({ starts_on: plus(s.today, day), due_on: plus(s.today, 6) })

  /* Taken back, the diamond has its mark again; pressed, it is brought in,
     and no date changes. */
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => datesOf(page, launch.id)).toEqual({ starts_on: null, due_on: plus(s.today, 6) })
  await page.locator('[data-timeline-scroll]').evaluate((el) => {
    el.scrollLeft -= 320
  })
  await away.click()
  await expect(bar(page, launch.id)).toBeInViewport({ timeout: 5_000 })
  await expect(away).toHaveCount(0)
  expect(await datesOf(page, launch.id)).toEqual({ starts_on: null, due_on: plus(s.today, 6) })

  /* A start alone, off the window: its empty days take a due date by a
     press, and a press on its mark only shows it. */
  const { loose } = s.tasks
  await page.evaluate(
    async ([id, on]) => {
      const t = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      await fetch(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${t.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        body: JSON.stringify({ starts_on: on }),
      })
    },
    [loose.id, plus(s.today, 60)] as const,
  )
  const later = page.locator(`[data-timeline-row="${loose.id}"] [data-away="right"]`)
  await later.click()
  await expect(bar(page, loose.id)).toBeInViewport({ timeout: 5_000 })
  await page.waitForTimeout(500)
  expect(await datesOf(page, loose.id)).toEqual({ starts_on: plus(s.today, 60), due_on: null })
})

test('every list is a band, empty ones too; on a row with no dates a drag draws a bar and a click a diamond, ⌘Z takes it back, and a band’s + makes a task in it', async ({
  page,
}) => {
  await login(page)
  const s = await stage(page, Date.now())
  const { loose, other, launch } = s.tasks
  await page.goto(`/${s.ws}/${s.slug}/tasks?view=timeline`)

  /* Every list a band, the empty ones too. */
  const lists = await page.evaluate(async (slug) => {
    const t = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
    const h = { authorization: `Bearer ${t.access_token}`, 'x-api-version': '1' }
    const ps = (await (await fetch('/api/projects?limit=200', { headers: h })).json()) as { projects: { id: string; slug: string }[] }
    const p = ps.projects.find((x) => x.slug === slug)!
    const { lists } = (await (await fetch(`/api/projects/${p.id}/lists`, { headers: h })).json()) as {
      lists: { id: string; name: string; tasks: number }[]
    }
    return lists
  }, s.slug)
  for (const l of lists) await expect(page.locator(`[data-band="${l.id}"]`)).toBeVisible()
  const empty = lists.find((l) => l.tasks === 0)!
  await expect(page.locator(`[data-band="${empty.id}"]`)).toContainText('0')

  /* Late has no mark of its own: the bar ending left of today says it. */
  await expect(page.locator('[data-overdue]')).toHaveCount(0)

  /* An undated task is a row in its band, empty on the scale. */
  const row = page.locator(`[data-dateless="${loose.number}"]`)
  await expect(row).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/timeline-light.png` })

  /* Under the pointer, the empty day a press would draw on. */
  const r = (await row.boundingBox())!
  const y = r.y + r.height / 2
  await page.mouse.move(await dayX(page, 1), y)
  await expect(page.getByTestId('timeline-ghost')).toBeVisible()

  /* Across three days: both dates, in one request. */
  const sent: string[] = []
  page.on('request', (q) => {
    if (q.method() === 'PATCH' && q.url().includes('/api/tasks/')) sent.push(q.postData() ?? '')
  })
  await page.mouse.down()
  await page.mouse.move((await dayX(page, 1)) + 12, y, { steps: 2 })
  await page.mouse.move(await dayX(page, 3), y, { steps: 10 })
  await expect(page.getByTestId('timeline-said')).toContainText('→')
  await expect(page.getByTestId('timeline-draft')).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/timeline-draw.png` })
  await page.mouse.up()
  await expect.poll(() => datesOf(page, loose.id)).toEqual({ starts_on: plus(s.today, 1), due_on: plus(s.today, 3) })
  expect(sent.length).toBe(1)
  expect(JSON.parse(sent[0]!)).toEqual({ starts_on: plus(s.today, 1), due_on: plus(s.today, 3) })
  await expect(page.locator(`[data-bar="${loose.id}"][data-kind="bar"]`)).toBeVisible()
  await expect(page.locator(`[data-dateless="${loose.number}"]`)).toHaveCount(0)

  /* A click is the day it is due, alone: a diamond. */
  const second = (await page.locator(`[data-dateless="${other.number}"]`).boundingBox())!
  await page.mouse.click(await dayX(page, 2), second.y + second.height / 2)
  await expect.poll(() => datesOf(page, other.id)).toEqual({ starts_on: null, due_on: plus(s.today, 2) })
  expect(JSON.parse(sent[1]!)).toEqual({ due_on: plus(s.today, 2) })
  await expect(page.locator(`[data-bar="${other.id}"][data-kind="diamond"]`)).toBeVisible()

  /* ⌘Z takes it back to no dates. */
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => datesOf(page, other.id)).toEqual({ starts_on: null, due_on: null })
  await expect(page.locator(`[data-dateless="${other.number}"]`)).toBeVisible()
  await expect(page.locator(`[data-bar="${other.id}"]`)).toHaveCount(0)

  /* A diamond under the pointer opens into its day's bar, and its start
     stretches it back: the day stays the due date, the start is new.
     Leftwards, since a drag to the right at this width meets the edge
     where the scale scrolls under the hand. */
  await page.mouse.click(await dayX(page, 2), second.y + second.height / 2)
  await expect.poll(() => datesOf(page, other.id)).toEqual({ starts_on: null, due_on: plus(s.today, 2) })
  const gem = page.locator(`[data-bar="${other.id}"][data-kind="diamond"]`)
  await gem.hover()
  await expect.poll(() => gem.locator('[data-diamond-day]').evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
  const start = (await gem.locator('[data-grip="start"]').boundingBox())!
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  /* Two days of thirty-two to the left, from where the start was taken. */
  await page.mouse.move(start.x + start.width / 2 - 64, start.y + start.height / 2, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => datesOf(page, other.id)).toEqual({ starts_on: plus(s.today, 0), due_on: plus(s.today, 2) })
  await expect(page.locator(`[data-bar="${other.id}"][data-kind="bar"]`)).toBeVisible()

  /* On a diamond's row, a drag toward the diamond from its left draws a
     start; away from it, nothing. */
  const d = (await page.locator(`[data-timeline-row="${launch.id}"]`).boundingBox())!
  const dy = d.y + d.height / 2
  await page.mouse.move(await dayX(page, 2), dy)
  await page.mouse.down()
  await page.mouse.move(await dayX(page, 0), dy, { steps: 6 })
  await page.mouse.up()
  await expect.poll(() => datesOf(page, launch.id)).toEqual({ starts_on: null, due_on: plus(s.today, 6) })
  await page.mouse.move(await dayX(page, 2), dy)
  await page.mouse.down()
  await page.mouse.move(await dayX(page, 4), dy, { steps: 6 })
  await page.mouse.up()
  await expect.poll(() => datesOf(page, launch.id)).toEqual({ starts_on: plus(s.today, 2), due_on: plus(s.today, 6) })
  await expect(page.locator(`[data-bar="${launch.id}"][data-kind="bar"]`)).toBeVisible()

  /* A row with a bar draws nothing: a press on its empty days is no change. */
  const b = (await page.locator(`[data-timeline-row="${loose.id}"]`).boundingBox())!
  await page.mouse.move(await dayX(page, -3), b.y + b.height / 2)
  await expect(page.getByTestId('timeline-ghost')).toHaveCount(0)
  await page.mouse.down()
  await page.mouse.move(await dayX(page, -1), b.y + b.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect.poll(() => datesOf(page, loose.id)).toEqual({ starts_on: plus(s.today, 1), due_on: plus(s.today, 3) })

  /* The + at the right of a band's head makes a task in that list, a row
     of its band with no dates yet; there is no Add task row any more. */
  await expect(page.locator('[data-timeline-add]')).toHaveCount(0)
  const title = `Write the invite ${Date.now()}`
  /* At the window's right edge, in the band's head. */
  const plusBox = (await page.getByTestId(`timeline-add-${empty.id}`).boundingBox())!
  const headBox = (await page.locator(`[data-band="${empty.id}"]`).boundingBox())!
  expect(plusBox.y).toBeGreaterThan(headBox.y)
  expect(plusBox.y + plusBox.height).toBeLessThan(headBox.y + 56)
  await make(page, page.getByTestId(`timeline-add-${empty.id}`), title)
  if (!/view=timeline/.test(page.url())) await page.goto(`/${s.ws}/${s.slug}/tasks?view=timeline`)
  await expect(page.locator('[data-dateless]', { hasText: title })).toBeVisible()
  await expect(page.locator(`[data-band="${empty.id}"]`)).toContainText('1')

  if (SHOTS) {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${SHOTS}/timeline-dark.png` })
  }
})

test('the board’s View answers hide rows, a row carried to another band changes its list in one request, and the names keep their width', async ({
  page,
}) => {
  await login(page)
  const s = await stage(page, Date.now())
  const { brief, loose } = s.tasks
  /* A label on one task, to narrow by. */
  const label = `Launch ${Date.now()}`
  const todo = await page.evaluate(
    async ({ project, brief, label }) => {
      const t = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const h = { authorization: `Bearer ${t.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' }
      const made = (await (
        await fetch(`/api/projects/${project}/labels`, { method: 'POST', headers: h, body: JSON.stringify({ name: label }) })
      ).json()) as {
        id: string
      }
      await fetch(`/api/tasks/${brief}`, { method: 'PATCH', headers: h, body: JSON.stringify({ labels: [made.id] }) })
      const { lists } = (await (await fetch(`/api/projects/${project}/lists`, { headers: h })).json()) as {
        lists: { id: string; icon: string }[]
      }
      return lists.find((l) => l.icon === 'open')!.id
    },
    { project: s.project, brief: brief.id, label },
  )
  await page.goto(`/${s.ws}/${s.slug}/tasks?view=timeline`)
  await expect(page.locator(`[data-timeline-row="${loose.id}"]`)).toBeVisible()
  /* Names start at 360, where the column's edge stands. */
  expect(await namesWidth(page)).toBe(360)

  /* The titles start on one line, whatever the handles' digits. */
  const lefts = await page
    .locator('[data-timeline-title]')
    .evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().left)))])
  expect(lefts, 'titles start at different places').toHaveLength(1)

  /* A row lights under the pointer, its name with it, in the board's hover. */
  /* How lit it is, 0 to 1, moving over 150 ms rather than at once; and the
     lines over it and under it gone while it is lit, as the list's. */
  const row = page.locator(`[data-timeline-row="${loose.id}"]`)
  const lit = async () => Number(await row.evaluate((el) => getComputedStyle(el).getPropertyValue('--tl-lit')))
  const rules = async () =>
    row.evaluate((el) => {
      const own = [...el.querySelectorAll('[data-row-rule]')].map((r) => getComputedStyle(r).opacity)
      const next = el.nextElementSibling?.matches('[data-timeline-row],[data-timeline-add]')
        ? [...el.nextElementSibling.querySelectorAll('[data-row-rule]')].map((r) => getComputedStyle(r).opacity)
        : []
      return [...own, ...next]
    })
  expect(await lit()).toBe(0)
  await page.locator(`[data-timeline-name="${loose.number}"]`).hover()
  const early = await lit()
  expect(early, 'lit at once rather than over 150 ms').toBeLessThan(1)
  await expect.poll(lit).toBe(1)
  await expect.poll(async () => (await rules()).every((o) => o === '0')).toBe(true)

  /* A band's head under the pointer darkens its whole block, as the List's does. */
  const ground = async () =>
    page
      .locator('[data-band-ground]')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor)
  const quiet = await ground()
  await page.locator('[data-band] button').first().hover()
  await expect.poll(ground).not.toBe(quiet)

  /* The View menu's labels: a task without the label is not a row. The
     panel opens with focus left on the button that opened it, not on a
     control inside it. */
  await viewAnswers(page, true)
  expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid="view-panel"]'))).toBe(false)
  await page.locator(`[data-view-label="${label}"]`).click()
  await expect(page.locator(`[data-timeline-row="${loose.id}"]`)).toHaveCount(0)
  await expect(page.locator(`[data-timeline-row="${brief.id}"]`)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/timeline-view-panel.png` })
  await page.locator(`[data-view-label="${label}"]`).click()
  await expect(page.locator(`[data-timeline-row="${loose.id}"]`)).toBeVisible()
  await viewAnswers(page, false)

  /* Given from its row, with the List row's own picker: the menu, a
     person, and the server holds it — the task did not open. */
  const who = page.locator(`[data-timeline-row="${loose.id}"] [data-who]`)
  await who.click()
  const menu = page.locator('[data-who-menu]')
  await expect(menu).toBeVisible()
  const person = menu.locator('[data-who-pick]:not([data-who-pick="nobody"])').first()
  const picked = (await person.getAttribute('data-who-pick'))!
  await person.click()
  await expect(menu).toHaveCount(0)
  await expect(page).not.toHaveURL(new RegExp(`/tasks/${loose.number}`))
  await expect
    .poll(async () =>
      page.evaluate(async (id) => {
        const t = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
        const r = await fetch(`/api/tasks/${id}`, { headers: { authorization: `Bearer ${t.access_token}`, 'x-api-version': '1' } })
        return ((await r.json()) as { task: { assignee_ids: string[] } }).task.assignee_ids
      }, loose.id),
    )
    .toEqual([picked])

  /* Carried by its name into another band: its list, in one request. */
  const sent: string[] = []
  page.on('request', (q) => {
    if (q.method() === 'PATCH' && q.url().includes(`/api/tasks/${loose.id}`)) sent.push(q.postData() ?? '')
  })
  const name = (await page.locator(`[data-timeline-name="${loose.number}"]`).boundingBox())!
  const band = (await page.locator(`[data-band="${todo}"]`).boundingBox())!
  await page.mouse.move(name.x + 80, name.y + name.height / 2)
  await page.mouse.down()
  await page.mouse.move(name.x + 80, name.y + name.height / 2 + 12, { steps: 3 })
  await page.mouse.move(name.x + 80, band.y + band.height + 8, { steps: 16 })
  await expect(page.getByTestId('timeline-drop-line')).toBeVisible()
  await page.mouse.up()
  await expect
    .poll(async () =>
      page.evaluate(async (id) => {
        const t = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
        const r = await fetch(`/api/tasks/${id}`, { headers: { authorization: `Bearer ${t.access_token}`, 'x-api-version': '1' } })
        return ((await r.json()) as { task: { list_id: string } }).task.list_id
      }, loose.id),
    )
    .toBe(todo)
  expect(sent.length).toBe(1)
  expect(JSON.parse(sent[0]!).list_id).toBe(todo)
  await expect(page.locator(`[data-band="${todo}"]`)).toContainText('1')

  /* Show on each row: the number off hides the handles, and stays off
     over a reload; on again, they are back. */
  const handle = page.locator(`[data-timeline-name="${brief.number}"]`).getByText(new RegExp(`-${brief.number}$`))
  await expect(handle).toBeVisible()
  await viewAnswers(page, true)
  await page.getByTestId('shows-id').click()
  await expect(handle).toHaveCount(0)
  await page.reload()
  await expect(page.locator(`[data-timeline-name="${brief.number}"]`)).toBeVisible()
  await expect(handle).toHaveCount(0)
  await viewAnswers(page, true)
  await page.getByTestId('shows-id').click()
  await expect(handle).toBeVisible()
  await viewAnswers(page, false)

  /* The names column's edge: dragged wider, kept over a reload. */
  const edge = page.locator('[data-resizer="Width of the task names"]')
  const e = (await edge.boundingBox())!
  await page.mouse.move(e.x + e.width / 2, e.y + 200)
  await page.mouse.down()
  await page.mouse.move(e.x + e.width / 2 + 40, e.y + 200, { steps: 4 })
  await page.mouse.move(e.x + e.width / 2 + 80, e.y + 200, { steps: 4 })
  await page.mouse.up()
  expect(await namesWidth(page)).toBe(440)
  await page.reload()
  await expect(page.locator(`[data-timeline-name="${brief.number}"]`)).toBeVisible()
  expect(await namesWidth(page)).toBe(440)
})

test('a right-click on a bar removes its dates, and ⌘Z puts them back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page)
  const s = await stage(page, Date.now())
  const { review } = s.tasks
  await page.goto(`/${s.ws}/${s.slug}/tasks?view=timeline`)
  await expect(bar(page, review.id)).toBeVisible({ timeout: 15_000 })
  const before = await datesOf(page, review.id)
  await bar(page, review.id).click({ button: 'right' })
  await page.getByTestId('timeline-clear-dates').click()
  await expect(page.locator('[data-timeline-menu]')).toHaveCount(0)
  await expect.poll(() => datesOf(page, review.id)).toEqual({ starts_on: null, due_on: null })
  await expect(bar(page, review.id)).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => datesOf(page, review.id)).toEqual(before)
  await expect(bar(page, review.id)).toBeVisible()
})
