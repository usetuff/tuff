import { expect, test, type Page } from '@playwright/test'
import { drawnWhole, login, openProject } from './helpers.js'

/*
 * Blocks that arrived after the screen around them,
 *
 * Invisible here, where the server answers in a few milliseconds; a block
 * popping in on the deployment, where a second request lands two or three
 * hundred milliseconds after the first. So every test here puts that
 * distance back — each `/api` answer held for 200 ms — and asks of a
 * surface what somebody on the deployment sees: that it is there whole on
 * its first frame, and does not grow after it.
 */

/* 200, not more: a screen waits up to 400 ms for what it needs and then
   draws what it has, and four browsers beside the server here can add a
   hundred of their own to an answer — at 300 that left too little room,
   and the test failed on the deliberate fallback rather than on a fault. */
const SLOW = 200

async function slow(page: Page) {
  await page.route('**/api/**', async (r) => {
    await new Promise((res) => setTimeout(res, SLOW))
    await r.continue().catch(() => {})
  })
}

/** A call to the API as the signed-in person, from inside the page. */
async function call<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ([method, path, body]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
      const r = await fetch(`/api${path}`, {
        method,
        headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return (await r.json()) as T
    },
    [method, path, body] as const,
  ) as Promise<T>
}

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

/**
 * How many of `wanted` were on the screen on the first frame `anchor` was —
 * a block that comes later is a block that was not there then.
 */
async function onFirstFrame(page: Page, anchor: string, wanted: string, open: () => Promise<void>): Promise<number> {
  await page.evaluate(
    ([anchor, wanted]) => {
      const w = window as unknown as { firstCount: number | null }
      w.firstCount = null
      const look = () => {
        const a = document.querySelector(anchor)
        if (a && a.getBoundingClientRect().height > 0) {
          w.firstCount = document.querySelectorAll(wanted).length
          return
        }
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    },
    [anchor, wanted] as const,
  )
  await open()
  await expect.poll(() => page.evaluate(() => (window as unknown as { firstCount: number | null }).firstCount)).not.toBeNull()
  return (await page.evaluate(() => (window as unknown as { firstCount: number | null }).firstCount))!
}

/** Each count of `rows` seen, frame by frame, once the first is drawn. */
async function rowsSeen(page: Page, rows: string, open: () => Promise<void>, ms = 1200): Promise<number[]> {
  await page.evaluate(
    ([rows, span]) => {
      const w = window as unknown as { counts: number[] }
      w.counts = []
      let first = 0
      const look = (t: number) => {
        const n = document.querySelectorAll(rows).length
        if (n > 0) {
          if (!first) first = t
          if (w.counts[w.counts.length - 1] !== n) w.counts.push(n)
        }
        if (!first || t - first < span) requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    },
    [rows, ms] as const,
  )
  await open()
  await page.waitForTimeout(ms + 300)
  return page.evaluate(() => (window as unknown as { counts: number[] }).counts)
}

const go = (page: Page, path: string) =>
  page.evaluate((p) => {
    history.pushState(null, '', p)
    dispatchEvent(new PopStateEvent('popstate'))
  }, path)

test('a task opened by its link on a slow network is drawn with its comments, not before them', async ({ page }) => {
  await login(page)
  const { projects } = await call<{ projects: { id: string; name: string }[] }>(page, 'GET', '/projects')
  const site = projects.find((p) => p.name === 'Website')!
  const title = `Whole ${Date.now()}`
  const make = async (title: string, said: string[]) => {
    const made = await call<{ id: string; number: number }>(page, 'POST', `/projects/${site.id}/tasks`, { title, body: doc('Its words.') })
    for (const s of said) await call(page, 'POST', `/tasks/${made.id}/comments`, { body: doc(s) })
    return made
  }
  const first = await make(title, ['First', 'Second', 'Third'])
  const second = await make(`${title} again`, ['Only one'])
  /* The list behind draws the rows — and seeds each task's screen from
     them, the title without the words or the comments. */
  await openProject(page, 'Website')
  await expect(page.getByText(title, { exact: true })).toBeVisible()
  await slow(page)
  const at = (n: number) => new URL(page.url()).pathname.replace(/\/tasks.*$/, `/tasks/${n}`)

  // It does not grow once it is there.
  const heights = await drawnWhole(page, '[data-task-body]', () => go(page, at(first.number)))
  expect(heights.length, `the task grew under the reader: ${heights.join(' → ')}`).toBe(1)
  await expect(page.locator('[data-comment]')).toHaveCount(3)

  // And its comments are on its first frame.
  await go(page, new URL(page.url()).pathname.replace(/\/tasks.*$/, '/tasks'))
  await expect(page.getByText(`${title} again`)).toBeVisible()
  const comments = await onFirstFrame(page, '[data-task-body]', '[data-comment]', () => go(page, at(second.number)))
  expect(comments, 'the comments came after the task').toBe(1)
})

test('Members on a slow network opens with its agents and its people together', async ({ page }) => {
  await login(page)
  const { projects } = await call<{ projects: { id: string; name: string }[] }>(page, 'GET', '/projects')
  const site = projects.find((p) => p.name === 'Website')!
  const name = `Whole agent ${Date.now()}`
  const agent = await call<{ agent_id?: string }>(page, 'POST', '/agents', { name, project_ids: [site.id], reach: 'mcp' })
  expect(agent.agent_id, 'the agent was made').toBeTruthy()
  // Nothing about Members remembered: the first visit, on the deployment.
  await page.reload()
  await expect(page.getByTestId('nav-members')).toBeVisible({ timeout: 30_000 })
  await slow(page)
  const counts = await rowsSeen(page, '[data-members-column] [data-row]', async () => {
    await page.getByTestId('nav-members').click()
  })
  expect(counts.length, `the column grew a group under the people: ${counts.join(' → ')}`).toBe(1)
  await expect(page.locator('[data-members-column] [data-agent]').filter({ hasText: name })).toBeVisible()
})

/* And at full speed, the way it is opened most: the agents were read ahead
   and known, but the list the column draws them from was taken when the
   shell first drew, so they arrived a render after the people. */
test('Members opened for the first time draws its agents with its people, at full speed', async ({ page }) => {
  await login(page)
  const { projects } = await call<{ projects: { id: string; name: string }[] }>(page, 'GET', '/projects')
  const site = projects.find((p) => p.name === 'Website')!
  const name = `Whole agent fast ${Date.now()}`
  const agent = await call<{ agent_id?: string }>(page, 'POST', '/agents', { name, project_ids: [site.id], reach: 'mcp' })
  expect(agent.agent_id, 'the agent was made').toBeTruthy()
  await page.reload()
  await expect(page.getByTestId('nav-members')).toBeVisible({ timeout: 30_000 })
  const counts = await rowsSeen(page, '[data-members-column] [data-row]', async () => {
    await page.getByTestId('nav-members').click()
  })
  expect(counts.length, `the column grew a group under the people: ${counts.join(' → ')}`).toBe(1)
  await expect(page.locator('[data-members-column] [data-agent]').filter({ hasText: name })).toBeVisible()
})

test('a thread on a slow network opens with its replies in it', async ({ page }) => {
  await login(page)
  const { conversations } = await call<{ conversations: { id: string; name: string | null; kind?: string; project_id?: string | null }[] }>(
    page,
    'GET',
    '/conversations',
  )
  const room = conversations.find((c) => c.project_id)!
  const said = `Whole thread ${Date.now()}`
  const head = await call<{ id: string }>(page, 'POST', `/conversations/${room.id}/messages`, { body: doc(said) })
  for (const r of ['One', 'Two', 'Three']) {
    await call(page, 'POST', `/conversations/${room.id}/messages`, { body: doc(`${r} ${said}`), parent_id: head.id })
  }
  await go(page, `/${new URL(page.url()).pathname.split('/')[1]}/chat/${room.id}`)
  const message = page.locator('[data-message]').filter({ hasText: said }).first()
  await expect(message.getByTestId('open-thread')).toBeVisible({ timeout: 15_000 })
  await slow(page)
  const replies = await onFirstFrame(page, '[data-thread-history]', '[data-thread-history] [data-message]', () =>
    message.getByTestId('open-thread').click(),
  )
  // The message it hangs off and its three replies.
  expect(replies, 'the replies came after the thread').toBe(4)
})

/*
 * A task named in a message comes with its card, not after it,
 * The room opened on
 * its words and each card grew under them a round trip later.
 */
test('a room on a slow network opens with the cards of the tasks it names in it', async ({ page }) => {
  await login(page)
  const { conversations } = await call<{ conversations: { id: string; project_id?: string | null }[] }>(page, 'GET', '/conversations')
  const room = conversations.find((c) => c.project_id)!
  const title = `Whole card ${Date.now()}`
  const task = await call<{ id: string; number: number }>(page, 'POST', `/projects/${room.project_id}/tasks`, { title })
  const said = await call<{ id: string }>(page, 'POST', `/conversations/${room.id}/messages`, {
    body: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Look at ' },
            { type: 'taskref', attrs: { id: task.id, number: task.number, title } },
          ],
        },
      ],
    },
  })
  /*
   * The pointer on the room's row reads its newest page ahead, and the room
   * opens on it — so its words were drawn at once and its cards a round
   * trip later. Pressed once that page is in: the hover's, or the one read
   * ahead once the shell is drawn when the fixture's room has something
   * unread in it, after which the hover asks nothing — the test waited for
   * a request that never came, on main as well (6 December 2026).
   */
  const ahead = page.waitForResponse((r) => r.url().includes(`/conversations/${room.id}/messages`))
  /* A fresh tab: nothing of the room or its card kept from before. */
  await page.reload()
  const row = page.locator(`aside [data-room][data-order="${room.id}"]`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  await slow(page)
  await row.hover()
  await ahead
  const message = `[data-message-id="${said.id}"]`
  const card = `${message} [data-task-card="${task.id}"]`
  /* Every frame the message is on the screen: its height, and whether its
     card is in it. */
  await page.evaluate(
    ([message, card]) => {
      const w = window as unknown as { seen: { h: number; card: boolean }[] }
      w.seen = []
      let first = 0
      const look = (t: number) => {
        const el = document.querySelector(message)
        const h = el ? Math.round(el.getBoundingClientRect().height) : 0
        if (h > 0) {
          if (!first) first = t
          const now = { h, card: Boolean(document.querySelector(card)) }
          const last = w.seen[w.seen.length - 1]
          if (!last || last.h !== now.h || last.card !== now.card) w.seen.push(now)
        }
        if (!first || t - first < 1500) requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    },
    [message, card] as const,
  )
  await row.click()
  await expect(page.locator(card)).toContainText(title, { timeout: 15_000 })
  await page.waitForTimeout(1800)
  const seen = await page.evaluate(() => (window as unknown as { seen: { h: number; card: boolean }[] }).seen)
  // One height, with the card in it from the first frame the message had.
  expect(seen, 'the card came after its message').toEqual([{ h: seen[0]!.h, card: true }])
})

/*
 * The first open of a room after the page loads.
 * The start reads back the lists and not the rooms, so a
 * room opened yesterday stood empty for its page's round trip although its
 * page was on the disk, and a room never read in the tab opened as its
 * frame with nothing in it while the press's page was on its way.
 */
test('a room read before opens on what this machine kept of it after a reload, before the server answers', async ({ page }) => {
  await login(page)
  const { conversations } = await call<{ conversations: { id: string; project_id?: string | null }[] }>(page, 'GET', '/conversations')
  const room = conversations.find((c) => c.project_id)!
  const said = `Kept room ${Date.now()}`
  await call(page, 'POST', `/conversations/${room.id}/messages`, { body: doc(said) })
  const row = page.locator(`aside [data-room][data-order="${room.id}"]`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()
  const message = page.locator('[data-message]').filter({ hasText: said })
  await expect(message).toBeVisible({ timeout: 15_000 })
  /* Written to the disk a second after the answer — `data/memory.ts`. */
  await page.waitForTimeout(1500)
  /* Another screen, loaded afresh: nothing of the room in the tab. */
  await page.goto(`/${new URL(page.url()).pathname.split('/')[1]}`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  /* The room's page held until the room has been looked at. */
  let release!: () => void
  const held = new Promise<void>((r) => {
    release = r
  })
  await page.route(`**/api/conversations/${room.id}/messages*`, async (r) => {
    await held
    await r.continue().catch(() => {})
  })
  await row.click()
  try {
    await expect(message, 'the room waited for the server with its page on the disk').toBeVisible({ timeout: 5_000 })
  } finally {
    release()
  }
})

test('a room stays on the disk behind more tasks than the disk holds', async ({ page }) => {
  await login(page)
  const { conversations } = await call<{ conversations: { id: string; project_id?: string | null }[] }>(page, 'GET', '/conversations')
  const room = conversations.find((c) => c.project_id)!
  const said = `Kept behind tasks ${Date.now()}`
  await call(page, 'POST', `/conversations/${room.id}/messages`, { body: doc(said) })
  const row = page.locator(`aside [data-room][data-order="${room.id}"]`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()
  const message = page.locator('[data-message]').filter({ hasText: said })
  await expect(message).toBeVisible({ timeout: 15_000 })
  /* Written to the disk a second after the answer — `data/memory.ts`. */
  await page.waitForTimeout(1500)
  /* Somebody with a hundred and forty tasks: My Tasks keeps each of them on
     the disk, newer than the room. Their names alone are what is counted. */
  await page.evaluate(() => {
    const scope = localStorage.getItem('memory-scope')
    const names = JSON.parse(localStorage.getItem('memory-recent') ?? '[]') as string[]
    for (let i = 0; i < 140; i++) names.push(`${scope}|task:made-up-${i}`)
    localStorage.setItem('memory-recent', JSON.stringify(names))
  })
  /* Another screen, loaded afresh: nothing of the room in the tab. */
  await page.goto(`/${new URL(page.url()).pathname.split('/')[1]}`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  /* The next write to the disk, which is where the oldest are let go. */
  await expect
    .poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('memory-recent') ?? '[]') as string[]).length), { timeout: 15_000 })
    .toBeLessThanOrEqual(120)
  /* The room's page held until the room has been looked at. */
  let release!: () => void
  const held = new Promise<void>((r) => {
    release = r
  })
  await page.route(`**/api/conversations/${room.id}/messages*`, async (r) => {
    await held
    await r.continue().catch(() => {})
  })
  await row.click()
  try {
    await expect(message, 'the room waited for the server with its page on the disk').toBeVisible({ timeout: 5_000 })
  } finally {
    release()
  }
})

test('a room pressed with nothing kept of it opens with its messages in it, not as an empty frame', async ({ page }) => {
  await login(page)
  const { conversations } = await call<{ conversations: { id: string; project_id?: string | null }[] }>(page, 'GET', '/conversations')
  const project = conversations.find((c) => c.project_id)!.project_id!
  /* A room made now, so nothing has read it ahead: the rooms with unread
     messages are warmed once the shell is drawn, and a fixture's room may
     be one of them. Said in by this person, so it is not one. */
  const room = await call<{ id: string }>(page, 'POST', `/projects/${project}/conversations`, { name: `never-${Date.now()}` })
  await call(page, 'POST', `/conversations/${room.id}/messages`, { body: doc(`Never opened here ${Date.now()}`) })
  /* A fresh tab: nothing of the room kept in it. */
  await page.reload()
  const row = page.locator(`aside [data-room][data-order="${room.id}"]`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  await slow(page)
  /* Hovered and pressed at once, as Playwright does: the press waits for
     the page the hover asked for, up to 400 ms, rather than opening on
     the frame alone. */
  const drawn = await onFirstFrame(page, '[data-chat-composer]', '[data-message]', () => row.click())
  expect(drawn, 'the room opened as an empty frame').toBeGreaterThan(0)
})

test('a room pressed and still waiting gives way to the screen pressed after it, lit while it waits', async ({ page }) => {
  await login(page)
  const { conversations } = await call<{ conversations: { id: string; project_id?: string | null }[] }>(page, 'GET', '/conversations')
  const project = conversations.find((c) => c.project_id)!.project_id!
  const room = await call<{ id: string }>(page, 'POST', `/projects/${project}/conversations`, { name: `waits-${Date.now()}` })
  await call(page, 'POST', `/conversations/${room.id}/messages`, { body: doc(`Waiting ${Date.now()}`) })
  await page.reload()
  const row = page.locator(`aside [data-room][data-order="${room.id}"]`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  /* Its page never comes, so the press waits its whole 400 ms. */
  await page.route(`**/api/conversations/${room.id}/messages*`, () => {})
  await row.click()
  // The press is seen to land: the row is lit as the room being read.
  expect(
    await row.evaluate((el) => el.matches('[data-selected]') || el.querySelector('[data-selected]') !== null),
    'the pressed row is not lit while it waits',
  ).toBe(true)
  // A project pressed straight after: it opens, and the room does not come over it.
  const start = new URL(page.url()).pathname
  await page.locator('aside [data-project]').first().click()
  await expect.poll(() => new URL(page.url()).pathname).not.toBe(start)
  await page.waitForTimeout(1000)
  expect(new URL(page.url()).pathname, 'the room was pushed over the screen pressed after it').not.toContain('/chat')
})

test('a room pressed and still waiting gives way to the screen it was pressed on, pressed again', async ({ page }) => {
  await login(page)
  const { conversations } = await call<{ conversations: { id: string; project_id?: string | null }[] }>(page, 'GET', '/conversations')
  const project = conversations.find((c) => c.project_id)!.project_id!
  const room = await call<{ id: string }>(page, 'POST', `/projects/${project}/conversations`, { name: `stays-${Date.now()}` })
  await page.reload()
  const row = page.locator(`aside [data-room][data-order="${room.id}"]`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('nav-my').click()
  const start = new URL(page.url()).pathname
  await page.route(`**/api/conversations/${room.id}/messages*`, () => {})
  await row.click()
  // My Tasks pressed while it waits, already open: the last press wins.
  await page.getByTestId('nav-my').click()
  await page.waitForTimeout(1000)
  expect(new URL(page.url()).pathname, 'the room was pushed over the screen pressed after it').toBe(start)
})

test('a room kept from long ago gives way to the newest page when they share nothing, not above it with a gap', async ({ page }) => {
  await login(page)
  const { conversations } = await call<{ conversations: { id: string; project_id?: string | null }[] }>(page, 'GET', '/conversations')
  const project = conversations.find((c) => c.project_id)!.project_id!
  const room = await call<{ id: string }>(page, 'POST', `/projects/${project}/conversations`, { name: `gap-${Date.now()}` })
  const old = `Long ago ${Date.now()}`
  await call(page, 'POST', `/conversations/${room.id}/messages`, { body: doc(old) })
  await page.reload()
  const row = page.locator(`aside [data-room][data-order="${room.id}"]`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()
  const kept = page.locator('[data-message]').filter({ hasText: old })
  await expect(kept).toBeVisible({ timeout: 15_000 })
  /* Written to the disk a second after the answer — `data/memory.ts`. */
  await page.waitForTimeout(1500)
  /* Away, and more said than a page holds while away. */
  await page.goto(`/${new URL(page.url()).pathname.split('/')[1]}`)
  await expect(row).toBeVisible({ timeout: 30_000 })
  for (let i = 0; i < 55; i++) await call(page, 'POST', `/conversations/${room.id}/messages`, { body: doc(`Later ${i}`) })
  let release!: () => void
  const held = new Promise<void>((r) => {
    release = r
  })
  await page.route(`**/api/conversations/${room.id}/messages*`, async (r) => {
    await held
    await r.continue().catch(() => {})
  })
  await row.click()
  try {
    // Opened on what was kept…
    await expect(kept).toBeVisible({ timeout: 5_000 })
  } finally {
    release()
  }
  // …and that gives way to the newest page, which does not reach back to it.
  await expect(page.locator('[data-message]').filter({ hasText: 'Later 54' })).toBeVisible({ timeout: 15_000 })
  await expect(kept, 'the kept page stayed above the newest one with a gap between').toHaveCount(0)
})
