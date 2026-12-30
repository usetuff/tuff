import { test, expect, type Page } from '@playwright/test'
import { drawnWhole, login, openSettings } from './helpers.js'

/*
 * Settings › Notifications › Other apps,
 * Neither ntfy nor Discord is asked here:
 * what is refused is refused by the server before it, and what is set, sent
 * and failing is the server's answer as its own test pins it.
 */

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.getByTestId('notify-services').screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` })
}

test('a service is set up in place: nothing kept before Save, a wrong address refused in words, and Cancel forgets it', async ({
  page,
}) => {
  await login(page)
  await page.getByTestId('nav-settings').click()
  const heights = await drawnWhole(page, '[data-section="notifications"]', () => page.getByTestId('settings-section-notifications').click())
  expect(heights).toHaveLength(1)
  const section = page.getByTestId('notify-services')
  await expect(section.getByRole('heading', { name: 'Other apps' })).toBeVisible()
  await expect(section).toContainText('ntfy')
  await expect(section).toContainText('Discord')
  await shot(page, 'off')

  const puts: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/push/services') && r.method() !== 'GET') puts.push(r.method())
  })
  await page.getByTestId('notify-ntfy-set-up').click()
  const address = page.getByTestId('notify-ntfy-address')
  await expect(address).toBeFocused()
  await expect(address).toHaveAttribute('data-secret', '')
  await expect(page.getByTestId('notify-ntfy-token')).toHaveAttribute('data-secret', '')
  await expect(page.getByTestId('notify-ntfy-form')).toContainText('A token from a paid ntfy.sh account gives you your own')
  await expect(page.getByTestId('notify-ntfy-save')).toBeDisabled()
  await address.fill('https://ntfy.sh/two/parts')
  expect(puts).toEqual([])
  await shot(page, 'ntfy-form')
  await address.press('Enter')
  await expect(page.getByTestId('notify-ntfy-said')).toContainText('isn’t an ntfy topic’s address')
  /* What was typed stays, to be put right. */
  await expect(address).toHaveValue('https://ntfy.sh/two/parts')
  await shot(page, 'ntfy-refused')
  await address.fill('https://127.0.0.1/topic')
  await page.getByTestId('notify-ntfy-save').click()
  await expect(page.getByTestId('notify-ntfy-said')).toContainText('can’t send to that address')
  await page.getByTestId('notify-ntfy-cancel').click()
  await expect(address).toHaveCount(0)
  await page.getByTestId('notify-ntfy-set-up').click()
  await expect(address).toHaveValue('')
  await page.getByTestId('notify-ntfy-cancel').click()

  await page.getByTestId('notify-discord-set-up').click()
  await expect(section).toContainText('Anyone in that channel can read them.')
  await page.getByTestId('notify-discord-address').fill('https://example.com/api/webhooks/1/x')
  await page.getByTestId('notify-discord-save').click()
  await expect(page.getByTestId('notify-discord-said')).toContainText('isn’t a Discord webhook’s address')
  await shot(page, 'discord-refused')
})

test('on, it says where it goes; a test says what came of it; failing and stopped are said; turned off, it is gone', async ({ page }) => {
  const on = {
    service: 'ntfy',
    label: 'ntfy.sh',
    with_token: true,
    created_at: new Date().toISOString(),
    last_sent_at: null as string | null,
    failed_at: null as string | null,
    error: null as string | null,
    stopped_at: null as string | null,
    stopped: null as string | null,
  }
  let services: (typeof on)[] = []
  let sent: Record<string, unknown> | null = null
  let tries: { ok: boolean; error: string | null } = { ok: true, error: null }
  await page.route(/\/api\/push\/services(\/.*)?$/, async (r) => {
    const m = r.request().method()
    if (m === 'PUT') {
      sent = r.request().postDataJSON() as Record<string, unknown>
      services = [on]
    }
    if (m === 'DELETE') services = []
    if (m === 'POST') {
      if (tries.ok) services = [{ ...on, last_sent_at: new Date().toISOString() }]
      return r.fulfill({ json: { ...tries, services } })
    }
    return r.fulfill({ json: { services } })
  })
  await login(page)
  await openSettings(page, 'notifications')
  const hint = page.getByTestId('notify-ntfy-hint')
  await page.getByTestId('notify-ntfy-set-up').click()
  await page.getByTestId('notify-ntfy-address').fill(' ntfy.sh/a-hard-name ')
  await page.getByTestId('notify-ntfy-token').fill('tk_123')
  await page.getByTestId('notify-ntfy-save').click()
  await expect(hint).toContainText('Sending to ntfy.sh · nothing sent yet')
  expect(sent).toEqual({ address: 'ntfy.sh/a-hard-name', token: 'tk_123' })
  await expect(page.getByTestId('notify-ntfy-address')).toHaveCount(0)
  await expect(page.getByTestId('notify-services')).not.toContainText('a-hard-name')

  await page.getByTestId('notify-ntfy-test').click()
  await expect(page.getByTestId('notify-ntfy-said')).toContainText('Test sent. Check that it arrived.')
  await expect(hint).toContainText('last sent')
  await shot(page, 'on')
  tries = { ok: false, error: 'not_ntfy' }
  await page.getByTestId('notify-ntfy-test').click()
  await expect(page.getByTestId('notify-ntfy-said')).toContainText('doesn’t answer like ntfy')

  /* Read again: failing, then over for good, each said in the line. */
  services = [{ ...on, failed_at: new Date().toISOString(), error: 'unreachable' }]
  await page.reload()
  await expect(hint).toContainText('The server isn’t answering. Tuff will try again.')
  /* A word this page does not know is still a failure. */
  services = [{ ...on, failed_at: new Date().toISOString(), error: 'something_new' }]
  await page.reload()
  await expect(hint).toContainText('The last notification didn’t arrive.')
  await shot(page, 'failing')
  services = [{ ...on, stopped_at: new Date().toISOString(), stopped: 'refused' }]
  await page.reload()
  await expect(hint).toContainText('Stopped: ntfy refused the topic or the token.')
  await expect(page.getByTestId('notify-ntfy-test')).toHaveCount(0)
  await expect(page.getByTestId('notify-ntfy-set-up')).toBeVisible()
  await shot(page, 'stopped')

  services = [on]
  await page.reload()
  await page.getByTestId('notify-ntfy-off').click()
  await expect(hint).toContainText('in the ntfy app')
  await expect(page.getByTestId('notify-ntfy-set-up')).toBeVisible()
})

test('signing out of the other devices asks first when a service would stop', async ({ page }) => {
  await page.route('**/api/sessions', async (route) => {
    if (route.request().method() !== 'GET') return route.fulfill({ status: 500, body: '{}' })
    const got = await route.fetch()
    const body = (await got.json()) as { sessions: Record<string, unknown>[] }
    const other = { ...body.sessions[0], id: '00000000-0000-4000-8000-000000000001', current: false, new_sign_in: false }
    await route.fulfill({ response: got, json: { sessions: [...body.sessions, other], calendar_links: 0, notify_services: 1 } })
  })
  await login(page)
  await openSettings(page, 'security')
  await page.getByTestId('end-other-sessions').click()
  await expect(page.getByTestId('end-sessions-ask')).toContainText('also stops sending your notifications to ntfy and Discord')
  await page.getByTestId('end-sessions-cancel').click()
  await expect(page.getByTestId('end-sessions-ask')).toHaveCount(0)
})
