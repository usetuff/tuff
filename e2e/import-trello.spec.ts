import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { login, openProject, openSettings } from './helpers.js'

/*
 * A Trello board brought across from its JSON export.
 * The owner chooses the file in the workspace's settings, pairs
 * the board's people on Who's who, presses Import, reads what came, and
 * opens the project with the cards in it.
 *
 * The fixture is the export as Trello's object definitions give it; its
 * board is given an id and a name of this run's own, so a second run is a
 * second board rather than one already brought.
 */
test('a Trello board comes across from its export, its people paired by hand', async ({ page }) => {
  const stamp = Date.now().toString(16).padStart(12, '0').slice(-12)
  const board = JSON.parse(readFileSync(new URL('./fixtures/trello-board.json', import.meta.url), 'utf8')) as Record<string, unknown>
  board.id = `6740a1b2c3d4${stamp}`
  const name = `Spring launch ${stamp.slice(-5)}`
  board.name = name

  await login(page)
  await openSettings(page, 'import')
  await page.getByTestId('import-trello').click()
  await page.getByTestId('import-trello-file').setInputFiles({
    name: 'spring-launch.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(board)),
  })
  // Read here: the board, how many cards and comments, and its people.
  await expect(page.getByTestId('import-trello-panel')).toContainText(name)
  await expect(page.getByTestId('import-trello-panel')).toContainText('3 cards, 2 comments')
  const whos = page.getByTestId('whos-who')
  await expect(whos).toContainText('Ana Ruiz')
  await expect(whos).toContainText('Ben Okafor')
  // Ana is somebody here; Ben stays a name.
  const pick = page.getByTestId('whos-who-pick-5a1b2c3d4e5f60718293a4b5')
  await expect(pick.locator('option')).not.toHaveCount(1)
  await pick.selectOption({ index: 1 })
  const ana = await pick.locator('option:checked').textContent()

  await page.getByTestId('import-start').click()
  // What it brought, said under the finished import.
  const report = page.locator('[data-testid^="import-report-"]').first()
  await expect(report).toContainText('Brought 5 tasks and 2 comments.', { timeout: 30_000 })
  await expect(report).toContainText('Several people can be on one task, as in Trello.')
  await expect(report).toContainText('1 file Trello didn’t give')
  await expect(page.getByTestId(`import-progress-${board.id}`)).toContainText('Done')

  // The project, with the cards under their Trello numbers.
  await openProject(page, name)
  const brief = page.getByText('Write the launch brief').first()
  await expect(brief).toBeVisible()
  await expect(page.getByText('Book the venue').first()).toBeVisible()
  await brief.click()
  await expect(page.getByText('Created in Trello by Ana Ruiz').first()).toBeVisible()
  await expect(page.getByText('Draft the outline').first()).toBeVisible()
  if (ana) await expect(page.getByText(ana.trim()).first()).toBeVisible()
})
