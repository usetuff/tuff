import { test, expect, type Page } from '@playwright/test'
import { docKept, drawnWhole, login } from './helpers.js'

/** Where to leave pictures of the screens, for looking at them by hand. */
const SHOTS = process.env.SHOTS

/**
 * An agent suggests edits to a document and a person decides each.
 * Three through MCP: one accepted, one
 * declined, one whose words were changed by hand. Who may decide, two
 * presses at once and another workspace are the server's tests
 * (`suggested-edits.test.ts`).
 */

const LINES = ['Ship on Friday to everyone.', 'The team is ready.', 'Call the client first.']

/** A document in Website and three suggestions on it, made by an agent through MCP. */
async function suggested(page: Page): Promise<string> {
  const made = await page.evaluate(
    async ({ lines, n }) => {
      const s = JSON.parse(localStorage.getItem('session') ?? '{}') as { access_token?: string }
      const h = { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` }
      const me = (await (await fetch('/api/me', { headers: h })).json()) as { workspace: { slug: string } }
      const { projects } = (await (await fetch('/api/projects', { headers: h })).json()) as {
        projects: { id: string; slug: string; name: string }[]
      }
      const p = projects.find((x) => x.name === 'Website')!
      const post = async (path: string, body: unknown) => {
        const r = await fetch(path, { method: 'POST', headers: h, body: JSON.stringify(body) })
        if (!r.ok) throw new Error(`${path} ${r.status}`)
        return (await r.json()) as { id: string; token: string }
      }
      const body = { type: 'doc', content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) }
      const { id } = await post(`/api/projects/${p.id}/files`, { name: `Suggested ${n}`, body })
      const { token } = await post('/api/agents', { name: `Editor ${String(n).slice(-5)}`, project_ids: [p.id], reach: 'mcp' })
      const laid = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'edit_doc',
            arguments: {
              doc_id: id,
              suggest: true,
              edits: [
                { old: 'on Friday to', new: 'on Tuesday to' },
                { old: 'is ready', new: 'is <b>almost</b> ready' },
                { old: 'the client', new: 'the customer' },
              ],
            },
          },
        }),
      })
      const { file, comments } = (await (await fetch(`/api/files/${id}`, { headers: h })).json()) as {
        file: { number: number }
        comments: { suggestion?: { state: string } | null }[]
      }
      const open = comments.filter((c) => c.suggestion?.state === 'open').length
      if (open !== 3) throw new Error(`${open} suggestions: ${(await laid.text()).slice(0, 300)}`)
      return `/${me.workspace.slug}/${p.slug}/files/${file.number}`
    },
    { lines: LINES, n: Date.now() },
  )
  await page.goto(made)
  await expect(page.locator('[data-together]')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('file-body')).toHaveAttribute('contenteditable', 'true')
  return made
}

/** The document's own words, without what is drawn over them. */
const written = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="file-body"] p')]
      .map((p) => {
        const c = p.cloneNode(true) as HTMLElement
        c.querySelectorAll('[data-suggested-new], [data-caret]').forEach((x) => x.remove())
        return c.textContent ?? ''
      })
      .filter(Boolean),
  )

test('three edits an agent suggests: one accepted, one declined, one out of date', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page)
  await suggested(page)
  const body = page.getByTestId('file-body')
  const old = body.locator('[data-suggested-old]')
  const fresh = body.locator('[data-suggested-new]')

  // All three are drawn, the new words as text, and the document says what it said.
  await expect(old).toHaveText(['Friday', 'is', 'client'])
  await expect(fresh).toHaveText(['Tuesday', 'is <b>almost</b>', 'customer'])
  expect(await old.first().evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe('line-through')
  expect(await fresh.locator('b').count()).toBe(0)
  expect(await written(page)).toEqual(LINES)

  // The new words pressed open the thread beside them, whole.
  const card = page.locator('[data-words-card]')
  const heights = await drawnWhole(page, '[data-words-card]', () => fresh.first().click())
  expect(heights).toHaveLength(1)
  await expect(card.getByTestId('resolve-thread')).toHaveCount(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/suggested-open.png` })

  // Accepted: those words change and nothing else does. The card keeps its height.
  const before = (await card.boundingBox())!.height
  await card.getByTestId('accept-suggestion').click()
  await expect(card.locator('[data-suggestion="accepted"]')).toContainText('Accepted by')
  await expect.poll(() => written(page)).toEqual(['Ship on Tuesday to everyone.', LINES[1], LINES[2]])
  await expect(old).toHaveText(['is', 'client'])
  expect((await card.boundingBox())!.height).toBe(before)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/suggested-accepted.png` })
  await page.keyboard.press('Escape')
  await expect(card).toHaveCount(0)

  // Declined from the comments under the document: the words stay, and the thread folds.
  const list = page.locator('[data-discussion]')
  await list.locator('[data-thread]').filter({ hasText: 'almost' }).getByTestId('decline-suggestion').click()
  await expect(list.locator('[data-resolved]').filter({ hasText: 'Declined by' })).toBeVisible()
  await expect(old).toHaveText(['client'])
  expect(await written(page)).toEqual(['Ship on Tuesday to everyone.', LINES[1], LINES[2]])

  // The words of the last changed by hand: it is not struck through any more, and Accept says why.
  await body.locator('p').nth(2).click()
  await page.keyboard.press('Home')
  for (let i = 0; i < 'Call the cl'.length; i++) await page.keyboard.press('ArrowRight')
  await page.keyboard.type('XX')
  await expect(old).toHaveCount(0)
  await docKept(page, 'clXXient')
  const last = list.locator('[data-thread]').filter({ hasText: 'customer' })
  await last.getByTestId('accept-suggestion').click()
  await expect(last.locator('[data-suggestion="stale"]')).toHaveText('Out of date: the words have changed')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/suggested-stale.png` })
  expect(await written(page)).toEqual(['Ship on Tuesday to everyone.', LINES[1], 'Call the clXXient first.'])

  // And so after opening it again.
  await page.reload()
  await expect(page.locator('[data-together]')).toBeVisible({ timeout: 15_000 })
  await expect(list.locator('[data-resolved]')).toHaveCount(2)
  await expect(list.locator('[data-suggestion="stale"]')).toBeVisible()
  await expect(old).toHaveCount(0)
  expect(await written(page)).toEqual(['Ship on Tuesday to everyone.', LINES[1], 'Call the clXXient first.'])
})
