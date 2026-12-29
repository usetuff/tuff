import { test, expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { docKept, invitationTo, login, openProject, PASSWORD } from './helpers.js'

/**
 * A link to a comment: copied by whoever can
 * read it, it opens the task, the document or the announcement on the
 * comment, whatever it was folded under, marked for a moment and held there
 * until the reader does something.
 */

const doc = (...lines: string[]) => ({
  type: 'doc',
  content: lines.map((text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })),
})

async function asMe<T>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ([m, p, b]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const r = await fetch(`/api${p}`, {
        method: m,
        headers: { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` },
        ...(b !== undefined ? { body: JSON.stringify(b) } : {}),
      })
      if (!r.ok) throw new Error(`${m} ${p}: ${r.status} ${await r.text()}`)
      const said = await r.text()
      return (said ? JSON.parse(said) : {}) as unknown
    },
    [method, path, body] as const,
  ) as Promise<T>
}

/** Every comment marked on this page, from its first frame: the mark is there for two seconds. */
async function watched(page: Page): Promise<Page> {
  await page.addInitScript(() => {
    const seen: string[] = []
    ;(window as unknown as { __marked: string[] }).__marked = seen
    new MutationObserver((all) => {
      for (const m of all) {
        const el = m.target as HTMLElement
        if (el.hasAttribute('data-found-at')) seen.push(el.dataset.commentId ?? '')
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-found-at'] })
  })
  return page
}
const marked = (page: Page) => page.evaluate(() => (window as unknown as { __marked: string[] }).__marked)

async function aPage(browser: Browser, options: BrowserContextOptions = {}): Promise<Page> {
  const page = await watched(await (await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], ...options })).newPage())
  await login(page)
  return page
}
/** The same person's next window. */
const another = async (page: Page) => watched(await page.context().newPage())

const said = (page: Page, id: string, within = '') => page.locator(`${within} [data-comment-id="${id}"]`)

/** Where a comment stands under the top of the frame that scrolls it, on every frame for `ms`. */
const stood = (page: Page, id: string, ms = 0, within = '') =>
  page.evaluate(
    async ([id, ms, within]) => {
      const at: number[] = []
      const t0 = performance.now()
      await new Promise<void>((done) => {
        const look = () => {
          const el = document.querySelector<HTMLElement>(`${within} [data-comment-id="${id}"]`)
          const frame = el?.closest<HTMLElement>('[data-foot]')
          if (el && frame) at.push(Math.round(el.getBoundingClientRect().top - frame.getBoundingClientRect().top))
          if (performance.now() - t0 < ms) requestAnimationFrame(look)
          else done()
        }
        requestAnimationFrame(look)
      })
      return at
    },
    [id, ms, within] as const,
  )
/** Landed 96 under the top, and there on every frame of the next second and a half. */
async function landed(page: Page, id: string) {
  await expect(said(page, id).first()).toBeVisible({ timeout: 20_000 })
  await expect.poll(async () => Math.abs(((await stood(page, id))[0] ?? 0) - 96), { timeout: 10_000 }).toBeLessThanOrEqual(1)
  const at = await stood(page, id, 1500)
  expect(Math.max(...at) - Math.min(...at), `it moved: ${[...new Set(at)].join(' → ')}`).toBeLessThanOrEqual(1)
  expect(await marked(page)).toContain(id)
}
const scrolled = (page: Page) => page.locator('[data-foot]').evaluate((f) => Math.round(f.scrollTop))

type Where = { ws: string; id: string; slug: string }
async function projectNamed(page: Page, name: string): Promise<Where> {
  const me = await asMe<{ workspace: { slug: string } }>(page, 'GET', '/me')
  const { projects } = await asMe<{ projects: { id: string; slug: string; name: string }[] }>(page, 'GET', '/projects')
  const p = projects.find((x) => x.name === name)!
  return { ws: me.workspace.slug, id: p.id, slug: p.slug }
}
/** A task with a description, and its address. */
async function aTask(page: Page, p: Where, title: string, body: unknown = doc('What it is for.')) {
  const { id } = await asMe<{ id: string }>(page, 'POST', `/projects/${p.id}/tasks`, { title, body })
  const { task } = await asMe<{ task: { number: number } }>(page, 'GET', `/tasks/${id}`)
  return { id, at: `${new URL(page.url()).origin}/${p.ws}/${p.slug}/tasks/${task.number}` }
}
const say = async (page: Page, on: string, body: unknown, parent_id?: string) =>
  (await asMe<{ id: string }>(page, 'POST', `${on}/comments`, { body, ...(parent_id ? { parent_id } : {}) })).id
/** `n` comments, one after another. */
async function talk(page: Page, on: string, n: number, words: string): Promise<string[]> {
  return page.evaluate(
    async ([on, n, words]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const ids: string[] = []
      for (let i = 1; i <= n; i++) {
        const r = await fetch(`/api${on}/comments`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` },
          body: JSON.stringify({
            body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: `${words} ${i}` }] }] },
          }),
        })
        if (!r.ok) throw new Error(`comment ${i}: ${r.status} ${await r.text()}`)
        ids.push(((await r.json()) as { id: string }).id)
      }
      return ids
    },
    [on, n, words] as const,
  )
}

test('a reader copies a comment somebody else wrote, and it opens there in a new window, held until they scroll', async ({ browser }) => {
  test.setTimeout(150_000)
  const page = await aPage(browser)
  await page.goto('/')
  const p = await projectNamed(page, 'Onboarding')
  const stamp = Date.now()
  const task = await aTask(page, p, `A hundred said ${stamp}`)
  const all = await talk(page, `/tasks/${task.id}`, 100, 'Remark')
  const wanted = all[39]!

  /* A member who wrote none of it and may change none of it. */
  const email = `reader${stamp}@example.com`
  const invite = await asMe<{ token?: string }>(page, 'POST', '/invites', { email, project_ids: [p.id] })
  const them = await watched(await (await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })).newPage())
  await them.goto(await invitationTo(email, invite.token))
  await them.getByTestId('join-name').fill(`Reader ${stamp}`)
  await them.getByTestId('join-email').fill(email)
  await them.getByTestId('join-password').fill(PASSWORD)
  await them.getByTestId('join').click()
  await expect(them.getByTestId('nav-my')).toBeVisible({ timeout: 20_000 })
  await them.goto(task.at)
  const row = said(them, wanted)
  await row.scrollIntoViewIfNeeded()
  await row.hover()
  const tall = (await row.boundingBox())!.height
  await row.getByTestId('comment-menu').click()
  await expect(them.getByTestId('copy-comment-link')).toHaveText('Copy link')
  await expect(them.getByTestId('edit-comment')).toHaveCount(0)
  await expect(them.getByTestId('delete-comment')).toHaveCount(0)
  await them.getByTestId('copy-comment-link').click()
  await expect(row.getByRole('status')).toHaveText('Link copied')
  /* Said without the line it is on breaking in two. */
  expect((await row.boundingBox())!.height).toBe(tall)
  await expect(row.getByRole('status')).toHaveCount(0, { timeout: 5_000 })
  const link = `${task.at}#comment-${wanted}`
  expect(await them.evaluate(() => navigator.clipboard.readText())).toBe(link)

  const next = await another(them)
  await next.goto(link)
  await landed(next, wanted)
  await expect(said(next, wanted)).not.toHaveAttribute('data-found-at', /.*/, { timeout: 5_000 })

  /* Something said above it while they read: it stays where it stood. */
  await say(page, `/tasks/${task.id}`, doc('One more', 'on three', 'lines'))
  await expect(next.locator('[data-comment]').filter({ hasText: 'One more' })).toBeAttached({ timeout: 15_000 })
  expect((await stood(next, wanted, 500)).every((y) => Math.abs(y - 96) <= 1)).toBe(true)

  /* Scrolled away, it is left alone: the next one said does not bring them back. */
  await said(next, wanted).hover()
  await next.mouse.wheel(0, -900)
  await expect.poll(async () => (await stood(next, wanted))[0]).toBeGreaterThan(500)
  await say(page, `/tasks/${task.id}`, doc('And another', 'on two'))
  await expect(next.locator('[data-comment]').filter({ hasText: 'And another' })).toBeAttached({ timeout: 15_000 })
  expect((await stood(next, wanted, 700)).every((y) => y > 500)).toBe(true)

  /* A reload is an arrival. */
  await next.reload()
  await landed(next, wanted)

  await them.context().close()
  await page.context().close()
})

test('a long comment from before the two hundred a task carries is found, and drawn whole', async ({ browser }) => {
  test.setTimeout(150_000)
  const page = await aPage(browser)
  const p = await projectNamed(page, 'Website')
  const task = await aTask(page, p, `Two hundred and more ${Date.now()}`)
  const first = await say(page, `/tasks/${task.id}`, doc(...Array.from({ length: 60 }, (_, i) => `Where it began, line ${i + 1}`)))
  const answer = await say(page, `/tasks/${task.id}`, doc('And its answer'), first)
  await talk(page, `/tasks/${task.id}`, 210, 'Since then')

  const next = await another(page)
  await next.goto(`${task.at}#comment-${first}`)
  await landed(next, first)
  await expect(said(next, first).getByTestId('show-less')).toBeAttached()
  await expect(said(next, first)).toContainText('line 60')
  /* Still there after the task is read again. */
  await say(page, `/tasks/${task.id}`, doc('The newest of all'))
  await expect(next.locator('[data-comment]').filter({ hasText: 'The newest of all' })).toBeAttached({ timeout: 15_000 })
  await expect(said(next, first)).toBeVisible()

  /* Its answer, in its thread. */
  const last = await another(page)
  await last.goto(`${task.at}#comment-${answer}`)
  await expect(said(last, answer)).toBeInViewport({ timeout: 20_000 })
  expect(await marked(last)).toContain(answer)
  await expect(last.locator(`[data-thread="${first}"]`)).toContainText('And its answer')

  /* Not opened by hand, so not remembered: opened at something else, the long one is folded. */
  await expect(said(last, first).getByTestId('show-whole')).toBeAttached()

  /* And Show less folds it where it was opened by the link. */
  await said(next, first).getByTestId('show-less').click()
  await expect(said(next, first).getByTestId('show-whole')).toBeVisible()
  await page.context().close()
})

test('a thread on a document’s words opens beside them, settled too; with its words gone, in the list', async ({ browser }) => {
  test.setTimeout(150_000)
  const page = await aPage(browser)
  const p = await projectNamed(page, 'Website')
  const filler = (from: number, n: number) => Array.from({ length: n }, (_, i) => `Filler paragraph ${from + i}, words to scroll past.`)
  const body = doc(...filler(1, 30), 'The launch is on Monday.', ...filler(31, 20))
  const { id } = await asMe<{ id: string }>(page, 'POST', `/projects/${p.id}/files`, { name: `Dates ${Date.now()}`, body })
  const { file } = await asMe<{ file: { number: number } }>(page, 'GET', `/files/${id}`)
  const at = `${new URL(page.url()).origin}/${p.ws}/${p.slug}/files/${file.number}`
  await page.goto(at)
  await expect(page.locator('[data-together]')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('file-body')).toHaveAttribute('contenteditable', 'true')

  /* A comment on "Monday", as somebody makes one. */
  const line = page.getByTestId('file-body').locator('p').filter({ hasText: 'The launch is on Monday.' })
  await line.scrollIntoViewIfNeeded()
  /* Past the words, so the caret is after the last of them. No End: on a Mac it
     scrolls the document to its foot, at times after the words are chosen. */
  await line.click()
  await page.keyboard.press('ArrowLeft')
  for (let i = 0; i < 'Monday'.length; i++) await page.keyboard.press('Shift+ArrowLeft')
  await page.getByTestId('comment-on-words').click()
  await page.getByTestId('comment-on-words-field').fill('Monday or Tuesday?')
  await page.getByTestId('comment-on-words-field').press('Enter')
  await expect(page.locator('[data-words-card] [data-thread]')).toBeVisible()
  const top = (await page.locator('[data-words-card] [data-thread]').getAttribute('data-thread'))!
  await docKept(page, '"type":"comment"')
  const answer = await say(page, `/files/${id}`, doc('Tuesday, the printer is late.'), top)

  /* From the card itself, the link of the comment in it. */
  const inCard = page.locator('[data-words-card]').locator(`[data-comment-id="${top}"]`)
  await inCard.hover()
  await inCard.getByTestId('comment-menu').click()
  await page.getByTestId('copy-comment-link').click()
  await expect(inCard.getByRole('status')).toHaveText('Link copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${at}#comment-${top}`)

  /** Opened beside the words, which stand 96 under the top with the comment under them. */
  const beside = async (comment: string) => {
    const next = await another(page)
    await next.goto(`${at}#comment-${comment}`)
    const card = next.locator(`[data-words-card="${top}"]`)
    await expect(card.locator(`[data-comment-id="${comment}"]`)).toBeInViewport({ timeout: 20_000 })
    expect(await marked(next)).toContain(comment)
    const words = () =>
      next.evaluate((id) => {
        const el = document.querySelector<HTMLElement>(`[data-testid="file-body"] [data-comment~="${id}"]`)!
        return Math.round(el.getBoundingClientRect().top - el.closest<HTMLElement>('[data-foot]')!.getBoundingClientRect().top)
      }, top)
    await expect.poll(async () => Math.abs((await words()) - 96)).toBeLessThanOrEqual(1)
    const still = await stood(next, comment, 1500, '[data-words-card]')
    expect(Math.max(...still) - Math.min(...still), `it moved: ${[...new Set(still)].join(' → ')}`).toBeLessThanOrEqual(1)
    /* The list under the document has it too, and is not what was opened. */
    await expect(said(next, comment, '[data-discussion]')).not.toBeInViewport()
    return next
  }
  await (await beside(answer)).close()

  /* Settled: folded in the list, and beside its words all the same. */
  await asMe(page, 'PUT', `/comments/${top}/resolved`, { resolved: true })
  const settled = await beside(answer)
  await expect(settled.locator('[data-words-card]').getByTestId('reopen-thread')).toBeVisible()
  /* Its words tinted while the card is there; opened again and settled from it, they are not. */
  const tint = () =>
    settled.evaluate(
      (id) => getComputedStyle(document.querySelector(`[data-testid="file-body"] [data-comment~="${id}"]`)!).backgroundColor,
      top,
    )
  expect(await tint()).not.toBe('rgba(0, 0, 0, 0)')
  /* The second press after the first is answered: sent together, either may arrive first. */
  await Promise.all([
    settled.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith(`/comments/${top}/resolved`)),
    settled.locator('[data-words-card]').getByTestId('reopen-thread').click(),
  ])
  await settled.locator('[data-words-card]').getByTestId('resolve-thread').click()
  await expect.poll(tint).toBe('rgba(0, 0, 0, 0)')
  await expect(settled.locator(`[data-discussion] [data-thread="${top}"][data-resolved]`)).toBeAttached()
  await settled.keyboard.press('Escape')
  await expect(settled.locator('[data-words-card]')).toHaveCount(0)
  await settled.close()

  /* Its words written out of the document: the folded thread is opened in the list, at the answer. */
  await page.goto('about:blank')
  const write = await another(page)
  await write.goto(`${new URL(at).origin}/${p.ws}`)
  await expect(write.getByTestId('nav-my')).toBeVisible({ timeout: 20_000 })
  await asMe(write, 'PATCH', `/files/${id}`, { body: doc(...filler(1, 30), ...filler(31, 20)) })
  const listed = await another(page)
  await listed.goto(`${at}#comment-${answer}`)
  await expect(said(listed, answer, '[data-discussion]')).toBeInViewport({ timeout: 20_000 })
  await expect(listed.locator('[data-words-card]')).toHaveCount(0)
  await expect(listed.locator(`[data-discussion] [data-thread="${top}"][data-resolved]`)).toHaveCount(0)
  expect(await marked(listed)).toContain(answer)
  await page.context().close()
})

test('a link to a reply under an announcement, sent in a room, opens here; Back is the room, and Forward the reply', async ({
  browser,
}) => {
  test.setTimeout(120_000)
  const page = await aPage(browser)
  const p = await projectNamed(page, 'Website')
  const title = `Moved to Friday ${Date.now()}`
  const { id } = await asMe<{ id: string }>(page, 'POST', `/projects/${p.id}/posts`, { title, body: doc('Two more days for the printer.') })
  const { post } = await asMe<{ post: { number: number } }>(page, 'GET', `/posts/${id}`)
  const replies = await talk(page, `/posts/${id}`, 30, 'Reply')
  const at = `${new URL(page.url()).origin}/${p.ws}/${p.slug}/posts/${post.number}`
  const link = `${at}#comment-${replies[11]}`

  await openProject(page, 'Website')
  await page.getByTestId('tool-messages').click()
  const line = page.locator('[data-chat-composer]').first().getByLabel('Message')
  await expect(line).toBeVisible({ timeout: 30_000 })
  await line.fill(`What she answered: ${link}`)
  await line.press('Enter')
  const sent = page.locator('[data-history] [data-message]').filter({ hasText: 'What she answered:' }).last()
  await expect(sent).toBeVisible({ timeout: 15_000 })
  const room = new URL(page.url()).pathname
  const windows = page.context().pages().length
  await sent.locator(`a[href="${link}"]`).first().click()
  await expect(page).toHaveURL(link)
  await expect(page.getByTestId('post-title')).toHaveValue(title, { timeout: 15_000 })
  await landed(page, replies[11]!)
  expect(page.context().pages()).toHaveLength(windows)

  /* Its own Copy link is the announcement's, without the reply it was opened at. */
  await page.getByTestId('post-menu').click()
  await page.getByTestId('copy-post-link').click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(at)

  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`${room}$`))
  await expect(page.locator('[data-chat-composer]').first()).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(link)
  await landed(page, replies[11]!)
  await page.context().close()
})

test('on the task already open a link lands on the comment, and Back is where the reader was; from another task too', async ({
  browser,
}) => {
  test.setTimeout(120_000)
  const page = await aPage(browser)
  const p = await projectNamed(page, 'Website')
  const stamp = Date.now()
  const task = await aTask(page, p, `Long talk ${stamp}`)
  const talked = await talk(page, `/tasks/${task.id}`, 40, 'Remark')
  const other = await aTask(page, p, `Elsewhere ${stamp}`)
  const there = await talk(page, `/tasks/${other.id}`, 20, 'Said there')
  const here = `${task.at}#comment-${talked[4]}`
  const away = `${other.at}#comment-${there[9]}`
  await say(page, `/tasks/${task.id}`, doc(`See ${here}`))
  await say(page, `/tasks/${task.id}`, doc(`And ${away}`))

  await page.goto(`${task.at}?view=board`)
  for (const [link, comment, back] of [
    [here, talked[4]!, task.at],
    [away, there[9]!, task.at],
  ] as const) {
    const a = page.locator(`[data-comment] a[href="${link}"]`)
    await expect(a).toBeVisible({ timeout: 15_000 })
    /* Read some way down, with the link in sight. */
    await a.evaluate((el) => {
      const f = el.closest<HTMLElement>('[data-foot]')!
      f.scrollTop += el.getBoundingClientRect().top - f.getBoundingClientRect().top - 160
    })
    const was = await scrolled(page)
    expect(was).toBeGreaterThan(0)
    await a.click()
    await landed(page, comment)
    /* The board behind it is still the board. */
    expect(new URL(page.url()).search).toBe('?view=board')
    expect(new URL(page.url()).hash).toBe(`#comment-${comment}`)
    await page.goBack()
    await expect(page).toHaveURL(`${back}?view=board`)
    await expect(a).toBeVisible()
    await expect.poll(() => scrolled(page)).toBe(was)
  }
  await page.context().close()
})

test('a link to a comment that was deleted opens the task at its top, and says nothing', async ({ browser }) => {
  test.setTimeout(90_000)
  const page = await aPage(browser)
  const p = await projectNamed(page, 'Website')
  const title = `Taken back ${Date.now()}`
  const task = await aTask(page, p, title)
  const all = await talk(page, `/tasks/${task.id}`, 30, 'Remark')
  await asMe(page, 'DELETE', `/comments/${all[3]}`)
  for (const gone of [all[3]!, '0190a000-0000-7000-8000-000000000000', 'nothing']) {
    const next = await another(page)
    const errors: string[] = []
    next.on('pageerror', (e) => errors.push(String(e)))
    await next.goto(`${task.at}#comment-${gone}`)
    await expect(next.getByTestId('task-title')).toHaveValue(title, { timeout: 15_000 })
    await expect(said(next, all[29]!)).toBeAttached()
    await next.waitForTimeout(1500)
    expect(await scrolled(next)).toBe(0)
    expect(await marked(next)).toEqual([])
    expect(errors).toEqual([])
    await next.close()
  }
  await page.context().close()
})

test('on a phone the link is copied from the comment and followed in the room; reduced motion keeps the mark', async ({ browser }) => {
  test.setTimeout(120_000)
  const page = await aPage(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  const p = await projectNamed(page, 'Website')
  const task = await aTask(page, p, `In a pocket ${Date.now()}`)
  const all = await talk(page, `/tasks/${task.id}`, 30, 'Remark')
  await page.goto(task.at)
  const row = said(page, all[9]!)
  await row.scrollIntoViewIfNeeded()
  const tall = (await row.boundingBox())!.height
  await row.getByTestId('comment-menu').tap()
  await page.getByTestId('copy-comment-link').tap()
  await expect(row.getByRole('status')).toHaveText('Link copied')
  expect((await row.boundingBox())!.height).toBe(tall)
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(link).toBe(`${task.at}#comment-${all[9]}`)

  await page.goto(`${new URL(task.at).origin}/${p.ws}/${p.slug}/messages`)
  const line = page.locator('[data-chat-composer]').first().getByLabel('Message')
  await expect(line).toBeVisible({ timeout: 30_000 })
  await line.fill(`Here: ${link}`)
  await line.press('Enter')
  const a = page.locator('[data-history] [data-message]').locator(`a[href="${link}"]`).last()
  await expect(a).toBeVisible({ timeout: 15_000 })
  await a.tap()
  await expect(page).toHaveURL(link)
  /* There and then gone, with nothing between. */
  const lit = said(page, all[9]!)
  await expect(lit).toHaveAttribute('data-found-at', '', { timeout: 10_000 })
  expect(await lit.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
  await landed(page, all[9]!)
  await expect(lit).not.toHaveAttribute('data-found-at', /.*/, { timeout: 5_000 })
  await page.context().close()
})
