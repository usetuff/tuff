import { test, expect } from '@playwright/test'
import { login, openSettings } from './helpers.js'

/*
 * Beside each import's key, the product's own page where that key is made,
 * in a new tab. Trello is read from a file and asks for none.
 */
const PAGES: [string, string][] = [
  ['linear', 'https://linear.app/settings/account/security'],
  ['jira', 'https://id.atlassian.com/manage-profile/security/api-tokens'],
  ['asana', 'https://app.asana.com/0/my-apps'],
  ['plane', 'https://developers.plane.so/api-reference/introduction'],
  ['clickup', 'https://app.clickup.com/settings/apps'],
]

test('every import that asks for a key links to the page where that key is made', async ({ page }) => {
  await login(page)
  await openSettings(page, 'import')
  const section = page.getByTestId('import-from')
  await section.scrollIntoViewIfNeeded()
  for (const [source, href] of PAGES) {
    await section.getByTestId(`import-${source}`).click()
    const link = section.getByTestId('import-token-page')
    await expect(link).toHaveAttribute('href', href)
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  }
  await section.getByTestId('import-trello').click()
  await expect(section.getByTestId('import-token-page')).toHaveCount(0)
})
