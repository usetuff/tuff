import { test, expect, type Page } from '@playwright/test'
import { login, add, make, openAccount, openProject, setStatus } from './helpers.js'

/*
 * The feed in languages whose sentence is not in English's order —
 * `docs/specs/languages.md`, "A line of the feed". Korean says its verb last
 * and Chinese puts the thing before it, so the thing's name, which is the
 * button that opens it, stands in the middle of the line and still opens it.
 *
 * The choice is kept on an account the worker's other tests share, so it is
 * put back whatever happens.
 */
async function backToEnglish(page: Page) {
  await page.evaluate(async () => {
    const raw = localStorage.getItem('session')
    const token = raw ? (JSON.parse(raw) as { access_token?: string }).access_token : undefined
    localStorage.removeItem('tongue')
    if (token) {
      await fetch('/api/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ language: null }),
      })
    }
  })
}

test('a line of the feed is a sentence in Korean and in Chinese, and opens what it names', async ({ page }) => {
  await login(page)
  const stamp = Date.now()
  const title = `Fix the login ${stamp}`
  await add(page, 'new-project', `Told ${stamp}`)
  await openProject(page, `Told ${stamp}`)
  await page.getByTestId('tool-tasks').click()
  await make(page, page.getByTestId('create-new-task'), title)
  await expect(page.locator('[data-task]')).toHaveCount(1, { timeout: 15_000 })
  await setStatus(page, title, 'In Progress')
  await page.getByTestId('tool-activity').click()
  await expect(page.locator('[data-event]').filter({ hasText: title }).filter({ hasText: 'moved' })).toBeVisible({ timeout: 15_000 })
  const feed = page.url()

  try {
    for (const [tongue, moved, made] of [
      ['ko', new RegExp(`님이 ${title} 작업을 “[^”]+”에서 “In Progress”\\(으\\)로 이동했어요`), `님이 ${title} 작업을 만들었어요`],
      ['zh-CN', new RegExp(`将“${title}”从“[^”]+”移到了“In Progress”`), `创建了“${title}”`],
    ] as const) {
      await openAccount(page, 'preferences')
      await Promise.all([page.waitForEvent('load'), page.getByTestId('tongue').selectOption(tongue)])
      await expect(page.locator('html')).toHaveAttribute('lang', tongue)

      await page.goto(feed)
      const lines = page.locator('[data-event]').filter({ hasText: title })
      await expect(lines.filter({ hasText: moved })).toBeVisible({ timeout: 15_000 })
      await expect(lines.filter({ hasText: moved }).locator('[data-detail]')).toContainText('In Progress')
      await expect(lines.filter({ hasText: made })).toBeVisible()

      const name = lines.filter({ hasText: moved }).locator('[data-open-event]')
      await expect(name).toHaveText(title)
      await name.click()
      await expect(page.getByTestId('task-title')).toHaveValue(title, { timeout: 15_000 })
      /* Out of the task again: the way to Settings is the shell's. */
      await page.goto(feed)
    }
  } finally {
    await backToEnglish(page)
  }
})
