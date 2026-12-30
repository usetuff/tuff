import { test, expect, type Page } from '@playwright/test'
import { drawnWhole, login, openAccount, openSettings, joinsByLink } from './helpers.js'

/*
 * Settings, one screen of sections: your own
 * for everybody, the workspace's for whoever may change something on it,
 * each section an address, the two old addresses settling on theirs, and
 * on a phone a list with each section a page of its own.
 */

const slugOf = (page: Page) => new URL(page.url()).pathname.split('/')[1]!
const path = (page: Page) => new URL(page.url()).pathname

test('the old addresses land on their sections, and keep what came back on them', async ({ page }) => {
  /* A provider to sign in with, so the way back has a line to speak on. */
  await page.route('**/api/me/ways-in', (r) => r.fulfill({ json: { offered: ['github'], ways: [], password: true, asks: 'password' } }))
  await login(page)
  const ws = slugOf(page)

  /* Account: every link the product writes to it is about signing in — the
     new sign-in's push and letter — so Security, with the devices. */
  await page.goto(`/${ws}/account`)
  await expect(page.locator('[data-session]').first()).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/security`)
  await expect(page.getByTestId('settings-section-security')).toHaveAttribute('aria-current', 'page')
  // GitHub's way back says so, and rests on the profile, where who you are on GitHub is.
  await page.goto(`/${ws}/account?github=linked`)
  await expect(page.getByTestId('my-title')).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/profile`)

  // A sign-in way coming back belongs to Security.
  await page.goto(`/${ws}/account?ways=failed`)
  await expect(page.getByTestId('ways-said')).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/security`)

  // The screen's own address, with nothing after it: Profile, the owner's too.
  await page.goto(`/${ws}/settings`)
  await expect(page.locator('[data-whole="settings"]')).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/profile`)

  // Back from Slack or GitHub: Integrations, with what came back still on the address.
  await page.goto(`/${ws}/settings?slack=connected`)
  await expect(page.locator('[data-section="integrations"]')).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/integrations`)
  expect(new URL(page.url()).searchParams.get('slack')).toBe('connected')

  // And the audit log kept its address.
  await page.goto(`/${ws}/settings/audit`)
  await expect(page.locator('[data-audit-log]')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('settings-section-audit')).toHaveAttribute('aria-current', 'page')

  // Back walks the sections it went through, not the old addresses.
  await page.getByTestId('settings-section-notifications').click()
  await expect(page.locator('[data-section="notifications"]')).toBeVisible({ timeout: 15_000 })
  await page.goBack()
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/audit`)
})

test('the inbox opens over a section, and closing it puts the section back', async ({ page }) => {
  await login(page)
  const ws = slugOf(page)
  await page.goto(`/${ws}/settings/notifications`)
  await expect(page.getByTestId('settings-section-notifications')).toHaveAttribute('aria-current', 'page', { timeout: 15_000 })
  /* The inbox is an address over the screen; Settings settling its own
     address once took it straight back. */
  await page.getByTestId('nav-notifications').click()
  await expect(page.locator('[data-notes-panel]')).toBeVisible()
  await expect.poll(() => path(page)).toBe(`/${ws}/notifications`)
  await page.waitForTimeout(500)
  await expect(page.locator('[data-notes-panel]')).toBeVisible()
  await expect.poll(() => path(page)).toBe(`/${ws}/notifications`)
  await page.keyboard.press('Escape')
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/notifications`)
})

test('the column finds a section by what is on it, and Enter opens it', async ({ page }) => {
  await login(page)
  await openAccount(page)
  const find = page.getByTestId('find-settings')
  await find.fill('quiet')
  const rows = page.locator('[data-settings-column] [data-testid^="settings-section-"]')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toHaveAttribute('data-testid', 'settings-section-notifications')
  await find.press('Enter')
  await expect(page.getByTestId('quiet-from')).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => path(page)).toMatch(/\/settings\/notifications$/)
})

test('a member is offered only their own sections, and a workspace section’s address says whose it is', async ({ page, browser }) => {
  test.setTimeout(90_000)
  await login(page)
  await page.goto('/')
  const stamp = Date.now()
  /* A workspace of its own, so no studio gains a person; somebody joins it
     on a link that grants nothing. */
  const made = await page.evaluate(async (n) => {
    const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { access_token: string }
    const ask = (path: string, token: string, body?: unknown) =>
      fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${token}`, 'x-api-version': '1', 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }).then((r) => r.json())
    const ws = await ask('/api/workspaces', s.access_token, { name: `Sections ${n}` })
    const me = await ask('/api/me', ws.access_token)
    const into = (await ask('/api/invites', ws.access_token, { rights: [] })).token as string
    return { session: ws, slug: me.workspace.slug as string, into }
  }, stamp)

  const them = await (await browser.newContext()).newPage()
  try {
    await joinsByLink(them, made.into, { name: `Ren ${stamp}`, email: `ren${stamp}@example.com`, password: 'correct-horse-battery-staple' })
    await expect(them.getByTestId('nav-my')).toBeVisible({ timeout: 20_000 })

    // The gear opens their profile: their own sections, nothing of the workspace's.
    await them.getByTestId('nav-settings').click()
    await expect.poll(() => path(them)).toBe(`/${made.slug}/settings/profile`)
    await expect(them.getByTestId('my-title')).toBeVisible({ timeout: 15_000 })
    const column = them.locator('[data-settings-column]')
    for (const s of ['profile', 'preferences', 'notifications', 'security', 'tokens', 'leave']) {
      await expect(column.getByTestId(`settings-section-${s}`)).toBeVisible()
    }
    for (const s of ['plan', 'general', 'permissions', 'agents', 'integrations', 'import', 'audit']) {
      await expect(column.getByTestId(`settings-section-${s}`)).toHaveCount(0)
    }
    await expect(column).not.toContainText('Workspace')

    // The screen's own address opens on their profile.
    await them.goto(`/${made.slug}/settings`)
    await expect.poll(() => path(them)).toBe(`/${made.slug}/settings/profile`)

    // A workspace section's address, followed anyway: said plainly, not an empty page.
    await them.goto(`/${made.slug}/settings/permissions`)
    const closed = them.locator('[data-settings-closed]')
    await expect(closed).toContainText('Only the owner can change this workspace’s settings.', { timeout: 15_000 })
    await expect(them.getByLabel('who_creates_projects')).toHaveCount(0)
    await expect(column.getByTestId('settings-section-permissions')).toHaveCount(0)
  } finally {
    await them.context().close()
    await page.request.post('/api/workspace/delete', {
      headers: { authorization: `Bearer ${made.session.access_token as string}`, 'x-api-version': '1' },
      data: { name: `Sections ${stamp}`, password: 'correct-horse-battery-staple' },
    })
  }
})

test('on a phone the sections are a list, and each opens as a page with the way back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  const ws = slugOf(page)

  // From More, one Settings: the list of sections, in groups.
  await page.getByTestId('tab-more').click()
  await page.getByTestId('more-settings').click()
  await expect.poll(() => path(page)).toBe(`/${ws}/settings`)
  const column = page.locator('[data-settings-column]')
  await expect(column).toBeVisible({ timeout: 15_000 })
  await expect(column.getByTestId('settings-section-profile')).toBeVisible()
  await expect(column.getByTestId('settings-section-permissions')).toBeVisible()
  await expect(page.locator('[data-whole="settings"]')).toHaveCount(0)
  await expect(page.getByTestId('tab-more')).toHaveAttribute('aria-current', 'page')

  // A section is a page of its own, drawn whole, named in the bar.
  const heights = await drawnWhole(page, '[data-whole="settings"]', () => column.getByTestId('settings-section-notifications').click())
  expect(heights).toHaveLength(1)
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/notifications`)
  await expect(page.getByTestId('quiet-from')).toBeVisible()
  await expect(column).toBeHidden()
  await expect(page.locator('[data-bar-title]')).toContainText('Notifications')

  // Back to the list, then back to More.
  await page.getByTestId('bar-back').click()
  await expect.poll(() => path(page)).toBe(`/${ws}/settings`)
  await expect(column).toBeVisible()
  await page.getByTestId('bar-back').click()
  await expect(page.getByTestId('more-new-task')).toBeVisible({ timeout: 15_000 })
})

test('the gear on the bar is the one door into Settings, and the theme is chosen in Preferences', async ({ page }) => {
  // the settings spec.
  await login(page)
  const ws = slugOf(page)
  const gear = page.getByTestId('nav-settings')
  await expect(gear).toHaveAttribute('aria-label', 'Settings')
  await expect(gear).not.toHaveAttribute('aria-current', 'page')
  // Where the theme's glyph was: after the bell, before you.
  await expect(page.locator('[data-top-bar] [data-testid="theme"]')).toHaveCount(0)
  const x = async (id: string) => (await page.getByTestId(id).boundingBox())!.x
  expect(await x('nav-notifications')).toBeLessThan(await x('nav-settings'))
  expect(await x('nav-settings')).toBeLessThan(await x('my-presence'))

  // Neither the face's menu nor the workspace's offers Settings any more.
  await page.getByTestId('my-presence').click()
  await expect(page.getByTestId('sign-out')).toBeVisible()
  await expect(page.getByTestId('nav-account')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByTestId('workspace-menu').first().click()
  await expect(page.getByTestId('workspace-option').first()).toBeVisible()
  await expect(page.getByTestId('workspace-settings')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // The gear opens Settings where its address settles, drawn whole, and is lit there.
  const heights = await drawnWhole(page, '[data-whole="settings"]', () => gear.click())
  expect(heights).toHaveLength(1)
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/profile`)
  await expect(gear).toHaveAttribute('aria-current', 'page')

  // The palette's Settings is the same door.
  await page.getByTestId('nav-my').click()
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByTestId('palette-input').fill('Settings')
  await expect(page.getByTestId('palette-row').filter({ hasText: 'Account settings' })).toHaveCount(0)
  await page.locator('[data-testid="palette-row"][data-kind="view"]').filter({ hasText: 'Settings' }).first().click()
  await expect.poll(() => path(page)).toBe(`/${ws}/settings/profile`)

  // The theme, from Preferences: at once, nothing to save, and kept on reload.
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme)
  await openSettings(page, 'preferences')
  await expect(page.getByTestId('theme')).toHaveAttribute('data-theme-choice', 'system')
  await page.getByTestId('theme-dark').click()
  await expect.poll(theme).toBe('dark')
  await page.reload()
  await expect(page.getByTestId('theme')).toHaveAttribute('data-theme-choice', 'dark', { timeout: 15_000 })
  expect(await theme()).toBe('dark')
  await page.getByTestId('theme-light').click()
  await expect.poll(theme).toBe('light')
  await page.getByTestId('theme-system').click()
  await expect(page.getByTestId('theme')).toHaveAttribute('data-theme-choice', 'system')
})

test('a colour theme is chosen from its picture, kept, and there before the app is', async ({ page }) => {
  await login(page)
  await openSettings(page, 'preferences')
  const root = page.locator('html')
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  await page.getByTestId('theme-mint').click()
  await expect(root).toHaveAttribute('data-palette', 'mint')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await expect.poll(ground).toBe('rgb(12, 13, 13)')

  // The arrows walk them, as they do any set of radio buttons.
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByTestId('theme')).toHaveAttribute('data-theme-choice', 'sage')
  await expect(root).toHaveAttribute('data-theme', 'light')

  // The next start has the ground before a line of the app has run.
  await page.route('**/assets/*.js', (route) => route.abort())
  await page.reload({ waitUntil: 'commit' })
  await expect(root).toHaveAttribute('data-palette', 'sage')
  expect(await page.locator('meta[name="theme-color"]').first().getAttribute('content')).toBe('#dde5dd')
  await page.unroute('**/assets/*.js')
  await page.reload()
  await expect(page.getByTestId('theme')).toHaveAttribute('data-theme-choice', 'sage', { timeout: 15_000 })

  // A page that is dark for everybody wears nobody's palette.
  await page.goto('/forgot')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await expect(root).not.toHaveAttribute('data-palette', /./)

  // And the plain ones take the palette off.
  await page.goto('/')
  await expect(root).toHaveAttribute('data-palette', 'sage')
  await openSettings(page, 'preferences')
  await page.getByTestId('theme-light').click()
  await expect(root).not.toHaveAttribute('data-palette', /./)
  await expect(root).toHaveAttribute('data-theme', 'light')
  await page.getByTestId('theme-system').click()
})

test('a workspace whose own domain stopped carries the red dot on the gear, which then opens General', async ({ page }) => {
  // Moved off the workspace's mark with the door. The answer is /api/me's, held here.
  await page.route('**/api/me', async (route) => {
    const answer = await route.fetch()
    const me = await answer.json()
    if (me?.workspace) me.workspace.domain_stopped = true
    await route.fulfill({ response: answer, json: me })
  })
  await login(page)
  const gear = page.getByTestId('nav-settings')
  await expect(gear.getByTestId('domain-stopped-dot')).toBeVisible({ timeout: 15_000 })
  await expect(gear).toHaveAttribute('aria-label', 'Settings · Your domain stopped working')
  await expect(page.getByTestId('workspace-menu').first().getByTestId('workspace-alarm')).toHaveCount(0)
  await gear.click()
  await expect.poll(() => path(page)).toMatch(/\/settings\/general$/)
  await expect(page.locator('[data-settings-column] [data-settings-alarm]')).toBeVisible()
})
