import { test, expect, type Page } from '@playwright/test'

/**
 * The desktop app's pieces in the edition for a server of one's own.
 * The bridge is a fake that writes down what the
 * page asked of it; the whole of it is the hosted service's own code.
 */
async function fakeApp(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>
    const asked: unknown[][] = []
    w.__asked = asked
    const quiet = () => () => {}
    w.tuffDesktop = {
      version: '0.0.0-test',
      platform: 'darwin',
      runners: { list: async () => [], onChange: quiet },
      signIn: (provider: string) => {
        asked.push(['signIn', provider])
        return new Promise(() => {})
      },
      signInPending: async () => ({ code: '881-Q24' }),
      cancelSignIn: () => asked.push(['cancelSignIn']),
      signInCode: async () => ({ ok: false, reason: 'failed' }),
      badge: () => {},
      notify: () => {},
      onOpen: quiet,
      onNewTask: quiet,
      onToggleSidebar: quiet,
    }
  })
}

/* A server with a provider of its own, as `/auth/providers` says it. */
const ownProvider = (page: Page) =>
  page.route('**/auth/providers', (r) =>
    r.fulfill({
      json: { google: false, apple: false, github: false, oidc: true, oidc_name: 'Acme ID', mail: true, no_mail: false, sign_up: true },
    }),
  )

test('in the desktop app, a server’s own provider signs in through the browser, never in the window', async ({ page }) => {
  await fakeApp(page)
  await ownProvider(page)
  await page.goto('/signin')
  await page.getByTestId('with-oidc').click()
  await expect(page.getByTestId('mac-sign-in-waiting')).toBeVisible()
  await expect(page.getByTestId('mac-sign-in-code')).toHaveText('881-Q24')
  expect(new URL(page.url()).pathname).toBe('/signin')
  await page.getByTestId('mac-sign-in-cancel').click()
  await expect(page.getByTestId('with-oidc')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __asked: unknown }).__asked)).toEqual([['signIn', 'oidc'], ['cancelSignIn']])
})

test('in a browser, a server’s own provider is a link to it, and the way back to the app asks for the code', async ({ page }) => {
  await ownProvider(page)
  await page.goto('/signin')
  await expect(page.getByTestId('with-oidc')).toHaveAttribute('href', '/auth/oauth/oidc/start')
  await page.goto('/signin?handoff=not-a-ticket&app_client=desktop')
  await expect(page.getByTestId('back-to-app-code')).toBeVisible()
  await expect(page.getByTestId('back-to-app-only-here')).toBeVisible()
})
