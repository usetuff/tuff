import { test, expect } from '@playwright/test'
import { drawnWhole, login } from './helpers.js'

/*
 * Quick actions. Kept once, sent
 * from the task's menu, from the list's and from the palette, as a comment.
 */
test.use({ actionTimeout: 8000 })
test('a request is kept, sent on a task, and found again from the list and the palette', async ({ page }) => {
  test.setTimeout(60_000)
  await login(page)
  await page.goto('/')
  await expect(page.getByTestId('nav-my')).toBeVisible()
  const stamp = Date.now()
  const made = await page.evaluate(async (stamp) => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const post = async (path: string, body: unknown) =>
      (await (
        await fetch(`/api${path}`, {
          method: 'POST',
          headers: { authorization: `Bearer ${s.access_token}`, 'x-api-version': '1', 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).json()) as { id: string; slug: string; number: number; agent_id: string }
    const project = await post('/projects', { name: `Quick ${stamp}` })
    const agent = await post('/agents', { name: `Helper ${String(stamp).slice(-4)}`, project_ids: [project.id], reach: 'mcp' })
    const task = await post(`/projects/${project.id}/tasks`, { title: `Paint ${stamp}` })
    return { slug: project.slug, task: task.id, agent: agent.agent_id }
  }, stamp)
  const ws = new URL(page.url()).pathname.split('/')[1]
  await page.goto(`/${ws}/${made.slug}/tasks`)
  const name = `Helper ${String(stamp).slice(-4)}`
  const row = page.getByText(`Paint ${stamp}`).first()
  await row.click({ button: 'right' })

  // Kept: a name, the words and whom they are for. One height throughout.
  const w = page.getByTestId('quick-actions')
  const heights = await drawnWhole(page, '[data-testid="quick-actions"]', () => page.getByTestId('task-quick').click())
  expect(heights, heights.join(' → ')).toHaveLength(1)
  await expect(page.getByTestId('quick-send')).toBeDisabled()
  const before = (await w.boundingBox())!.height
  await page.getByTestId('quick-new').click()
  await page.getByTestId('quick-name').fill('Review it')
  await page.getByTestId('quick-text').fill('Review this.\nSay what you ran.')
  await page.getByTestId('quick-draft-agent').selectOption(made.agent)
  await page.getByTestId('quick-shared').check()
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/quick-edit.png` })
  await page.getByTestId('quick-save').click()
  await expect(w.locator('[data-quick]')).toHaveCount(1)
  expect((await w.boundingBox())!.height).toBe(before)

  // What it will send and whom it wakes are said before the press.
  await expect(page.getByTestId('quick-say')).toHaveValue('Review this.\nSay what you ran.')
  await expect(w).toContainText(`Wakes ${name}`)
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/quick.png` })
  await page.getByTestId('quick-send').click()
  await expect(w).toHaveCount(0)
  await row.click()
  await expect(page.getByText('Say what you ran.')).toBeVisible()
  await expect(page.locator('[data-comment]').first()).toContainText(name)

  // From the palette, over the open task: chosen there, changed before it goes.
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('review it')
  await page.locator('[data-kind="quick"]').first().click()
  await expect(page.getByTestId('quick-say')).toHaveValue(/Review this/)
  await page.getByTestId('quick-say').fill('Once more')
  await page.getByTestId('quick-agent').selectOption('')
  await page.getByTestId('quick-send').click()
  await expect(w).toHaveCount(0)
  await expect(page.getByText('Once more')).toBeVisible()

  // Deleted.
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('quick act')
  await page.locator('[data-kind="quick"]').first().click()
  await w.locator('[data-quick-edit]').click()
  await page.getByTestId('quick-delete').click()
  await expect(w.locator('[data-quick]')).toHaveCount(0)
})
