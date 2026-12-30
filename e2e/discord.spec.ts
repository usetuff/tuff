import { test, expect } from '@playwright/test'
import { login, openProject } from './helpers.js'

/*
 * A project's Discord channel. Discord
 * itself is not asked here: what is refused is refused before it, and the
 * linked state is the server's answer as its test pins it.
 */
test('a Discord channel says what it will be sent, and a wrong address is refused in words', async ({ page }) => {
  await login(page)
  await openProject(page, 'Website')
  await page.getByTestId('tool-settings').first().click()
  const section = page.getByTestId('project-discord')
  await section.scrollIntoViewIfNeeded()
  await expect(section).toContainText('will be posted in that channel')
  const press = page.getByTestId('discord-post-here')
  await expect(press).toBeDisabled()
  const field = page.getByTestId('discord-url')
  await expect(field).toHaveAttribute('data-secret', '')
  if (process.env.SHOTS_DIR) await section.screenshot({ path: `${process.env.SHOTS_DIR}/discord-form.png` })
  await field.fill('https://example.com/api/webhooks/123456/not-a-real-token')
  await press.click()
  await expect(page.getByTestId('discord-hint')).toContainText('isn’t a Discord webhook’s address')
  /* What was pasted stays, to be put right. */
  await expect(field).toHaveValue(/example\.com/)
  if (process.env.SHOTS_DIR) await section.screenshot({ path: `${process.env.SHOTS_DIR}/discord-refused.png` })
})

test('a linked channel names its webhook and who set it, and stopping puts the form back', async ({ page }) => {
  let linked = true
  await page.route(/\/api\/projects\/[^/]+\/discord$/, (r) => {
    if (r.request().method() === 'DELETE') {
      linked = false
      return r.fulfill({ status: 204 })
    }
    return r.fulfill({
      json: { link: linked ? { name: 'Tuff news', linked_by_name: 'Ada', stopped_at: null, stopped: null } : null, can_link: true },
    })
  })
  await login(page)
  await openProject(page, 'Website')
  await page.getByTestId('tool-settings').first().click()
  const section = page.getByTestId('project-discord')
  await section.scrollIntoViewIfNeeded()
  await expect(section).toContainText('Posting through the webhook “Tuff news”, set by Ada.')
  await expect(page.getByTestId('discord-link')).toHaveCount(0)
  if (process.env.SHOTS_DIR) await section.screenshot({ path: `${process.env.SHOTS_DIR}/discord-linked.png` })
  await page.getByTestId('discord-stop').click()
  await expect(page.getByTestId('discord-link')).toBeVisible()
})
