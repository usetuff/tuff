import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import { login } from './helpers.js'

/**
 * A file that did not go up is said.
 * A file whose permissions went after it was picked
 * is one the browser cannot read, as it cannot read one still in iCloud.
 */

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAFAAAAAoCAIAAADmAupWAAAATklEQVR4nO3PAQ3AIADAMEAO5hCMmbv4k71VsM197viT9XXA2wzXGa4zXGe4znCd4TrDdYbrDNcZrjNcZ7jOcJ3hOsN1husM1xmuM1z3AL/zAcRgtCDyAAAAAElFTkSuQmCC',
  'base64',
)

async function project(page: Page) {
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('session')!).access_token as string)
  const headers = { authorization: `Bearer ${token}`, 'x-api-version': '1', 'content-type': 'application/json' }
  const { id, slug } = (await (await page.request.post('/api/projects', { headers, data: { name: `Unsent ${Date.now()}` } })).json()) as {
    id: string
    slug: string
  }
  const { lists } = (await (await page.request.get(`/api/projects/${id}/lists`, { headers })).json()) as { lists: { id: string }[] }
  const made = await page.request.post(`/api/projects/${id}/tasks`, { headers, data: { title: 'Fence', list_id: lists[0]!.id } })
  const { number } = (await made.json()) as { number: number }
  const ws = new URL(page.url()).pathname.split('/')[1]
  return { base: `/${ws}/${slug}`, task: `/${ws}/${slug}/tasks/${number}` }
}

/* Pasted into the task's description, as the clipboard hands a file over. */
const paste = (page: Page, name: string) =>
  page
    .locator('.ProseMirror')
    .first()
    .evaluate(
      async (el, { b64, name }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        const data = new DataTransfer()
        data.items.add(new File([bytes], name, { type: 'image/png' }))
        ;(el as HTMLElement).focus()
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      },
      { b64: PNG.toString('base64'), name },
    )

test('a picture whose upload fails is said by its name, and one that goes up is not', async ({ page }) => {
  await login(page)
  const { task } = await project(page)
  await page.goto(task)
  await expect(page.locator('.ProseMirror').first()).toBeVisible()

  await paste(page, 'fine.png')
  await expect(page.locator('[data-attachment]:not([data-sending]) img')).toHaveCount(1)
  await expect(page.locator('[data-not-sent]')).toHaveCount(0)

  await page.route('**/uploads*', (r) => r.abort())
  await paste(page, 'lost.png')
  const said = page.locator('[data-not-sent="failed"]')
  await expect(said).toContainText('lost.png')
  await expect(page.locator('[data-attachment] img')).toHaveCount(1)
  await said.getByRole('button').click()
  await expect(said).toHaveCount(0)
})

test('a file that cannot be read says to download it first, in a line and in Files', async ({ page }) => {
  test.skip(process.getuid?.() === 0, 'root reads a file whose permissions are gone')
  await login(page)
  const { base, task } = await project(page)
  /* Picked, and then closed to the browser before a byte is read. */
  const unreadable = async (input: string) => {
    const path = join(mkdtempSync(join(tmpdir(), 'unsent-')), 'cloud.png')
    writeFileSync(path, PNG)
    const field = page.locator(input).first()
    /* The page hears of the file only once it is out of reach. */
    await page.evaluate(() => {
      const hold = (e: Event) => e.stopImmediatePropagation()
      for (const t of ['input', 'change']) window.addEventListener(t, hold, true)
      ;(window as { letGo?: () => void }).letGo = () => {
        for (const t of ['input', 'change']) window.removeEventListener(t, hold, true)
      }
    })
    await field.setInputFiles(path)
    chmodSync(path, 0)
    await field.evaluate((el) => {
      ;(window as { letGo?: () => void }).letGo?.()
      el.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  await page.goto(task)
  await unreadable('[data-attach-input]')
  await expect(page.locator('[data-not-sent="unreadable"]')).toContainText('cloud.png')
  await expect(page.locator('[data-uploading], [data-holding]')).toHaveCount(0)
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })

  await page.goto(`${base}/files`)
  await unreadable('[data-testid="upload"]')
  await expect(page.locator('[data-going="failed"]')).toContainText('iCloud')
})

test('an upload stopped by hand says nothing', async ({ page }) => {
  await login(page)
  const { task } = await project(page)
  await page.goto(task)
  await page.route('**/uploads*', () => {})
  await page.locator('[data-attach-input]').first().setInputFiles({ name: 'slow.png', mimeType: 'image/png', buffer: PNG })
  await page.locator('[data-uploading]').hover()
  await page.locator('[data-remove-attached]').click()
  await expect(page.locator('[data-uploading]')).toHaveCount(0)
  await page.waitForTimeout(500)
  await expect(page.locator('[data-not-sent]')).toHaveCount(0)
})
