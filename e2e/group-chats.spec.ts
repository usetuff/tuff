import { expect, test, type Page } from '@playwright/test'
import { drawnWhole, login } from './helpers.js'

/* Somebody added to a talk of two starts a group; a group is named,
   takes somebody in, says so on a line of its own, and is left. */

const asMe = <T>(page: Page, path: string, body?: unknown): Promise<T> =>
  page.evaluate(
    async ([p, b]) => {
      const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
      const r = await fetch(`/api${p}`, {
        method: b ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', 'x-api-version': '1', authorization: `Bearer ${s.access_token}` },
        ...(b ? { body: JSON.stringify(b) } : {}),
      })
      return (await r.json()) as never
    },
    [path, body] as const,
  )

test('somebody added to a talk of two starts a group, which is named, takes one more in and is left', async ({ page }) => {
  await login(page)
  const me = await asMe<{ actor: { id: string }; workspace: { slug: string } }>(page, '/me')
  const { people } = await asMe<{ people: { actor_id: string; name: string; agent?: boolean }[] }>(page, '/people')
  const [a, b] = people.filter((p) => p.actor_id !== me.actor.id && !p.agent)
  /* The demo has two other people: the one more is an agent. */
  const { projects } = await asMe<{ projects: { id: string }[] }>(page, '/projects')
  const c = { name: `Helper ${Date.now()}`, actor_id: '' }
  c.actor_id = (await asMe<{ agent_id: string }>(page, '/agents', { name: c.name, project_ids: [projects[0]!.id], reach: 'mcp' })).agent_id
  const dm = await asMe<{ id: string }>(page, '/conversations/direct', { actor_ids: [a!.actor_id] })
  await page.goto(`/${me.workspace.slug}/chat/${dm.id}`)
  await expect(page.locator('[data-dm-head]')).toContainText(a!.name)

  const panel = page.locator('[data-group-settings]')
  await page.getByTestId('group-settings').click()
  await expect(panel).toContainText('This starts a new group chat')
  await expect(panel.getByTestId('group-name')).toHaveCount(0)
  await panel.locator(`[data-pick-member="${b!.actor_id}"]`).click()
  await panel.getByTestId('group-save').click()
  await expect(page).not.toHaveURL(new RegExp(dm.id))
  await expect(page.locator('[data-room-title]')).toContainText(b!.name)
  const group = page.url()

  /* Named, and one more in, by one press. */
  const heights = await drawnWhole(page, '[data-group-settings]', () => page.getByTestId('group-settings').click())
  expect(heights.length, `the panel changed height as it opened: ${heights.join(' → ')}`).toBe(1)
  await expect(panel).toContainText('everything said here before')
  await expect(panel.locator(`[data-pick-member="${a!.actor_id}"]`)).toHaveCount(0)
  const name = `Launch ${Date.now()}`
  await panel.getByTestId('group-name').fill(name)
  await panel.locator(`[data-pick-member="${c.actor_id}"]`).click()
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/group-panel.png` })
  await panel.getByTestId('group-save').click()
  await expect(page.locator('[data-room-title]')).toHaveText(name)
  await expect(page.locator('[data-group-notice="renamed"]')).toHaveText(`You named the group “${name}”`)
  await expect(page.locator('[data-group-notice="added"]')).toHaveText(`You added ${c.name}`)
  await expect(page.locator('[data-members="4"]').first()).toBeVisible()
  await page.getByTestId('group-settings').click()
  await panel.locator(`[data-group-agent="${c.name}"]`).getByTestId('group-agent-out').click()
  await expect(page.locator('[data-group-notice="removed"]')).toHaveText(`You removed ${c.name}`)
  await expect(page.locator('[data-members="3"]').first()).toBeVisible()
  /* A line, and nothing that can be answered or edited. */
  await expect(page.locator('[data-history] [data-message]')).toHaveCount(0)
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/group-room.png` })

  await page.getByTestId('group-settings').click()
  await panel.getByTestId('group-leave').click()
  await expect(page.getByTestId('leave-channel-dialog')).toContainText('Leave this group?')
  await page.getByTestId('leave-channel-go').click()
  await expect(page).not.toHaveURL(group)
  await expect(page.getByText(name)).toHaveCount(0)
})
