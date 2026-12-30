import { test, expect } from '@playwright/test'
import { login, PASSWORD } from './helpers.js'

/*
 * What a keyboard and a screen reader are given — `docs/specs/
 * accessibility.md`.
 */
test('what is folded away is out of the keyboard’s reach, and names stand where only glyphs are drawn', async ({ page }) => {
  await login(page)
  await page.goto('/')
  await expect(page.getByTestId('nav-my')).toBeVisible()
  const ws = new URL(page.url()).pathname.split('/')[1]

  /* A row of projects is its name's button, with the row's own actions beside it. */
  await page.goto(`/${ws}/projects`)
  const row = page.locator('[data-project-row]', { hasText: 'Website' })
  await expect(row.getByRole('button', { name: 'Website', exact: true })).toBeVisible()
  await row.getByRole('button', { name: 'Website', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/${ws}/website/`))

  /* A person's rights, folded: drawn at no height, and nothing in them takes the focus. */
  await page.goto(`/${ws}/website/settings`)
  const toggle = page.getByTestId('member-rights-toggle').first()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  const folded = toggle.locator('xpath=../following-sibling::div[1]')
  await expect(folded).toHaveAttribute('inert', '')
  await toggle.focus()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('[aria-hidden="true"], [inert]'))).toBe(false)
  await toggle.click()
  await expect(folded).not.toHaveAttribute('inert', '')

  /* A phone draws the board's switch as glyphs, and each still has its word. */
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/${ws}/website/tasks?view=list`)
  await expect(page.getByRole('button', { name: 'Board', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
})

test('a message that arrives in the open room is said, and the room itself is not read out', async ({ page, browser }) => {
  await login(page)
  await page.goto('/')
  const stamp = Date.now()
  const made = await page.evaluate(async (n) => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const ask = (path: string, token: string, body?: unknown) =>
      fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }).then((r) => r.json())
    const ws = await ask('/api/workspaces', s.access_token, { name: `Heard ${n}` })
    const me = await ask('/api/me', ws.access_token)
    const project = await ask('/api/projects', ws.access_token, { name: `Room ${n}` })
    const into = (await ask('/api/invites', ws.access_token, { project_ids: [project.id], rights: [] })).token as string
    return { slug: me.workspace.slug as string, project: project.slug as string, into, session: ws }
  }, stamp)
  const them = await (await browser.newContext()).newPage()
  await them.goto(`/invite/${made.into}`)
  await them.getByTestId('join-name').fill(`Ana ${stamp}`)
  await them.getByTestId('join-email').fill(`ana${stamp}@example.com`)
  await them.getByTestId('join-password').fill(PASSWORD)
  await them.getByTestId('join').click()
  await expect(them.getByTestId('nav-my')).toBeVisible({ timeout: 20_000 })

  await page.evaluate((s) => localStorage.setItem('session', JSON.stringify(s)), made.session)
  for (const p of [page, them]) {
    await p.goto(`/${made.slug}/${made.project}/messages`)
    await expect(p.locator('[data-message-field]')).toBeVisible()
  }
  await expect(page.locator('[data-heard]')).toHaveText('')
  await them.locator('[data-message-field]').click()
  await them.keyboard.type('Is it ready?')
  await them.keyboard.press('Enter')
  await expect(page.locator('[data-heard]')).toHaveText(`Ana ${stamp}: Is it ready?`)
  await expect(them.locator('[data-heard]')).toHaveText('')
})
