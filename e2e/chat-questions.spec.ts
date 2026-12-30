import { test, expect, type Page } from '@playwright/test'
import { drawnWhole, invitationTo, login, PASSWORD } from './helpers.js'

/*
 * An agent asks in a conversation.
 * A row over the line to write on holds the oldest
 * question the reader may answer; pressed, it answers, goes to the message
 * and leaves. Who may answer and what is refused are the server's tests
 * (`server/test/chat-questions.test.ts`).
 */

const SHOTS = process.env.SHOTS
const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

/** A request to the API: as whoever the page is signed in as, or with an agent's token. */
async function call<T>(page: Page, method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const r = await page.evaluate(
    async ([m, p, b, t]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const r = await fetch(`/api${p}`, {
        method: m as string,
        headers: { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${t ?? s.access_token}` },
        ...(b ? { body: JSON.stringify(b) } : {}),
      })
      return { ok: r.ok, status: r.status, body: (await r.json().catch(() => null)) as unknown }
    },
    [method, path, body ?? null, token ?? null] as const,
  )
  expect(r.ok, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`).toBe(true)
  return r.body as T
}

/** A project of its own with an agent on it, and the room both are in. */
async function aRoom(page: Page) {
  await login(page)
  await page.locator('aside [data-project]').first().waitFor({ timeout: 30_000 })
  const n = String(Date.now()).slice(-6)
  const { id: project } = await call<{ id: string }>(page, 'POST', '/projects', { name: `Asks ${n}` })
  const { token, agent_id } = await call<{ token: string; agent_id: string }>(page, 'POST', '/agents', {
    name: `Asker ${n}`,
    project_ids: [project],
    reach: 'mcp',
  })
  const { conversations } = await call<{ conversations: { id: string; project_id: string | null }[] }>(page, 'GET', '/conversations')
  const room = conversations.find((c) => c.project_id === project)!.id
  const ws = new URL(page.url()).pathname.split('/')[1]!
  /* The list of rooms has heard of it before it is opened. */
  await page.reload()
  await expect(page.locator('aside [data-project]', { hasText: `Asks ${n}` })).toBeVisible({ timeout: 30_000 })
  const { actor } = await call<{ actor: { id: string } }>(page, 'GET', '/me')
  const ask = (text: string, more: object = {}) =>
    call<{ id: string }>(
      page,
      'POST',
      `/conversations/${room}/messages`,
      { body: doc(text), choices: [{ label: 'Keep it' }, { label: 'Remove it', recommended: true }], to: [actor.id], ...more },
      token,
    )
  return { n, project, room, ws, token, agent: agent_id, ask, at: `/${ws}/chat/${room}` }
}

/** The room, opened from the app that is already there rather than by a load of the page. */
const opened = (page: Page, at: string) =>
  page.evaluate((to) => {
    history.pushState(null, '', to)
    dispatchEvent(new PopStateEvent('popstate'))
  }, at)

const row = (page: Page) => page.locator('[data-waiting-row]')

test('a question in a room stands over its line, is answered there and goes to the message', async ({ page }) => {
  test.setTimeout(120_000)
  const s = await aRoom(page)
  for (let i = 0; i < 24; i++) await call(page, 'POST', `/conversations/${s.room}/messages`, { body: doc(`Line ${i}`) })
  const first = await s.ask('Keep the old route after the move?')
  for (let i = 24; i < 48; i++) await call(page, 'POST', `/conversations/${s.room}/messages`, { body: doc(`Line ${i}`) })
  const second = await s.ask('Which name for the table?')

  /* Drawn whole, the oldest first, with how many wait. */
  const heights = await drawnWhole(page, '[data-waiting-row]', () => opened(page, s.at))
  expect(heights).toHaveLength(1)
  await expect(row(page)).toHaveAttribute('data-waiting-row', first.id)
  await expect(row(page)).toContainText('Keep the old route after the move?')
  await expect(row(page).locator('[data-waiting-count]')).toHaveText('2 waiting')

  /* Pressed: the message is far up the history, and it is gone to. */
  const asked = page.locator(`[data-message-id="${first.id}"]`)
  await page.mouse.move(760, 350)
  await page.mouse.wheel(0, 5000)
  await expect(asked).not.toBeInViewport()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/room.png` })
  await row(page).locator('[data-choice="1"]').click()
  await expect(asked).toBeInViewport()
  await expect(asked.locator('[data-answered]')).toContainText('Answered: Remove it')
  await expect(row(page)).toHaveAttribute('data-waiting-row', second.id)
  await expect(row(page).locator('[data-waiting-count]')).toHaveCount(0)
  await expect
    .poll(async () => (await call<{ answer: number | null }>(page, 'GET', `/messages/${first.id}/answer`, undefined, s.token)).answer)
    .toBe(1)

  /* Answered in its message, the row goes the same. */
  await row(page).locator('[data-waiting-reach]').click()
  const later = page.locator(`[data-message-id="${second.id}"]`)
  await expect(later).toBeInViewport()
  await later.locator('[data-choice="0"]').click()
  await expect(later.locator('[data-answered]')).toContainText('Answered: Keep it')
  await expect(row(page)).toHaveCount(0)
  await page.reload()
  await expect(later.locator('[data-answered]')).toBeVisible({ timeout: 20_000 })
  await expect(row(page)).toHaveCount(0)
})

test('the row coming and going moves nothing in the list', async ({ page }) => {
  test.setTimeout(120_000)
  const s = await aRoom(page)
  for (let i = 0; i < 40; i++) await call(page, 'POST', `/conversations/${s.room}/messages`, { body: doc(`Line ${i}`) })
  await opened(page, s.at)
  const last = page.locator('[data-message]', { hasText: 'Line 39' })
  await expect(last).toBeInViewport()

  /* Reading further up: the line under the eye holds still. */
  await page.mouse.move(600, 350)
  await page.mouse.wheel(0, -500)
  await expect(last).not.toBeInViewport()
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const w = window as unknown as { tops: number[]; watched: Element }
    w.tops = []
    w.watched = [...document.querySelectorAll('[data-message]')].find((el) => el.getBoundingClientRect().top > 200)!
    const look = () => {
      const top = Math.round(w.watched.getBoundingClientRect().top)
      if (w.tops.at(-1) !== top) w.tops.push(top)
      requestAnimationFrame(look)
    }
    look()
  })
  const q = await s.ask('Is this the right week?')
  await expect(row(page)).toBeVisible()
  await call(page, 'PUT', `/messages/${q.id}/closed`, {}, s.token)
  await expect(row(page)).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => (window as unknown as { tops: number[] }).tops)).toHaveLength(1)

  /* At the newest message, it stays in sight over the row. */
  await page.mouse.wheel(0, 5000)
  await expect(page.locator(`[data-message-id="${q.id}"]`)).toBeInViewport()
  const next = await s.ask('And this one?')
  await expect(row(page)).toBeVisible()
  await page.waitForTimeout(300)
  const gap = await page.evaluate((id) => {
    const m = document.querySelector(`[data-message-id="${id}"]`)!.getBoundingClientRect()
    return document.querySelector('[data-waiting-row]')!.getBoundingClientRect().top - m.bottom
  }, next.id)
  expect(gap).toBeGreaterThanOrEqual(0)
})

test('a question in a thread waits in the thread and not over the room', async ({ page }) => {
  test.setTimeout(90_000)
  const s = await aRoom(page)
  const head = await call<{ id: string }>(page, 'POST', `/conversations/${s.room}/messages`, { body: doc('The release notes') })
  const q = await s.ask('Send them to everybody today?', { parent_id: head.id })
  await page.goto(s.at)
  const top = page.locator(`[data-message-id="${head.id}"]`).first()
  await expect(top).toBeVisible({ timeout: 20_000 })
  await expect(row(page)).toHaveCount(0)
  await top.getByRole('button', { name: /1 reply/ }).click()
  const thread = page.locator('[data-thread]')
  await expect(thread.locator('[data-waiting-row]')).toHaveAttribute('data-waiting-row', q.id)
  await expect(row(page)).toHaveCount(1)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/thread.png` })
  await thread.locator('[data-waiting-row] [data-choice="0"]').click()
  await expect(thread.locator(`[data-message-id="${q.id}"] [data-answered]`)).toContainText('Answered: Keep it')
  await expect(row(page)).toHaveCount(0)
})

test('an approval in a room: the owner has the row and Needs you, a member the words alone', async ({ page, browser }) => {
  test.setTimeout(120_000)
  const s = await aRoom(page)
  const email = `ask${s.n}@example.com`
  const { token: invite } = await call<{ token?: string }>(page, 'POST', '/invites', { email, project_ids: [s.project] })
  const them = await (await browser.newContext()).newPage()
  try {
    await them.goto(await invitationTo(email, invite))
    await them.getByTestId('join-name').fill('Robin')
    await them.getByTestId('join-email').fill(email)
    await them.getByTestId('join-password').fill(PASSWORD)
    await them.getByTestId('join').click()
    await expect(them.getByTestId('nav-my')).toBeVisible({ timeout: 20_000 })

    const asked = await call<{ id: string }>(
      page,
      'POST',
      `/conversations/${s.room}/approvals`,
      { what: 'Push the fix to the release branch', kind: 'git.push', ref: 'release/1.4' },
      s.token,
    )
    await them.goto(s.at)
    const theirs = them.locator(`[data-question="${asked.id}"]`)
    await expect(theirs).toContainText('Push the fix to the release branch', { timeout: 20_000 })
    await expect(theirs.locator('button[data-choice]')).toHaveCount(0)
    await expect(row(them)).toHaveCount(0)

    await page.goto(s.at)
    await expect(row(page)).toContainText('Lets it push to the remote, once')
    await expect(row(page).locator('[data-choice]')).toHaveText(['Approve', 'Deny'])
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/approval.png` })
    await page.getByTestId('nav-notifications').click()
    await page.getByTestId('notes-needs-you').click()
    const needs = page.locator(`[data-question-row="${asked.id}"]`)
    await expect(needs).toContainText('Push the fix to the release branch')
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/needs-you.png` })
    await page.getByTestId('close-notes').click()
    await row(page).getByRole('button', { name: 'Deny' }).click()
    await expect(page.locator(`[data-question="${asked.id}"] [data-answered]`)).toContainText('Denied')
    await expect(theirs.locator('[data-answered]')).toContainText('Denied')
  } finally {
    await them.context().close()
  }
})

test('a second press does not answer the question that comes under it', async ({ page }) => {
  test.setTimeout(120_000)
  const s = await aRoom(page)
  const asked = [await s.ask('First?'), await s.ask('Second?'), await s.ask('Third?')]
  const answered = async (i: number) =>
    (await call<{ answer: number | null }>(page, 'GET', `/messages/${asked[i]!.id}/answer`, undefined, s.token)).answer
  await opened(page, s.at)
  await expect(row(page)).toHaveAttribute('data-waiting-row', asked[0]!.id)
  await expect(row(page).locator('[data-choice="0"]')).toBeEnabled()

  /* Twice on one spot, as a hand does: the second lands on the next question's button. */
  const at = (await row(page).locator('[data-choice="0"]').boundingBox())!
  await page.mouse.click(at.x + 12, at.y + 12)
  await expect(row(page)).toHaveAttribute('data-waiting-row', asked[1]!.id)
  await page.mouse.click(at.x + 12, at.y + 12)
  await expect.poll(() => answered(0)).toBe(0)
  await page.waitForTimeout(500)
  expect(await answered(1)).toBeNull()
  await expect(row(page)).toHaveAttribute('data-waiting-row', asked[1]!.id)

  /* Swapped by the agent taking its question back: a press already on its way is not the next one's. */
  await page.evaluate((next) => {
    new MutationObserver((_, o) => {
      const el = document.querySelector<HTMLElement>(`[data-waiting-row="${next}"] [data-choice="0"]`)
      if (!el) return
      o.disconnect()
      el.click()
    }).observe(document.body, { subtree: true, childList: true, attributes: true })
  }, asked[2]!.id)
  await call(page, 'PUT', `/messages/${asked[1]!.id}/closed`, {}, s.token)
  await expect(row(page)).toHaveAttribute('data-waiting-row', asked[2]!.id)
  await page.waitForTimeout(500)
  expect(await answered(2)).toBeNull()

  /* A moment later it is pressed as any. */
  await row(page).locator('[data-choice="0"]').click()
  await expect.poll(() => answered(2)).toBe(0)
  await expect(row(page)).toHaveCount(0)
})

test('an approval is read whole over the line before it is pressed, at one height', async ({ page }) => {
  test.setTimeout(120_000)
  const s = await aRoom(page)
  const what = `${'Push the fix for the invoice totals and the migration that goes with it to the release branch, '.repeat(3).slice(0, 184)} then tag v1.4.0`
  const ref = `release/${'invoice-totals-'.repeat(6)}ab`
  expect([what.length, ref.length]).toEqual([200, 100])
  const ask = (more: object) => call<{ id: string }>(page, 'POST', `/conversations/${s.room}/approvals`, more, s.token)
  const { id } = await ask({ what, kind: 'git.push', ref })

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto(`/${s.ws}`)
    await page.waitForTimeout(500)
    const heights = await drawnWhole(page, '[data-waiting-row]', () => opened(page, s.at))
    expect(heights, `one height at ${width}`).toHaveLength(1)
    await expect(row(page)).toHaveAttribute('data-waiting-row', id)
    await expect(row(page)).toContainText(what)
    await expect(row(page)).toContainText(ref)
    /* Nothing in it is cut, by its own box or by one round it. */
    const cut = await row(page).evaluate((el) => {
      const box = el.getBoundingClientRect()
      return [...el.querySelectorAll<HTMLElement>('[data-waiting-reach], [data-waiting-reach] *, [data-kind], [data-kind] *')]
        .filter((x) => {
          const b = x.getBoundingClientRect()
          const flows = getComputedStyle(x).display === 'inline'
          return (
            b.right > box.right + 1 ||
            b.bottom > box.bottom + 1 ||
            (!flows && (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 1))
          )
        })
        .map((x) => x.outerHTML.slice(0, 80))
    })
    expect(cut, `nothing cut at ${width}`).toEqual([])
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/approval-whole-${width}.png` })

    /* Another comes behind it: how many wait is said, and the row stands as it did. */
    const tall = (await row(page).boundingBox())!.height
    const more = await ask({ what: 'Merge it', kind: 'github.merge' })
    await expect(row(page).locator('[data-waiting-count]')).toHaveText('2 waiting')
    expect((await row(page).boundingBox())!.height).toBe(tall)
    await call(page, 'PUT', `/messages/${more.id}/closed`, {}, s.token)
    await expect(row(page).locator('[data-waiting-count]')).toHaveCount(0)
  }
})
