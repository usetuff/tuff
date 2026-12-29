import { test } from 'node:test'
import assert from 'node:assert/strict'
import { daysOf, instants, stretchOf } from '../src/data/searchWhen.js'

/* `docs/specs/palette.md`, "From when". */
const today = '2026-03-03'

test('a named stretch is the day it starts on, and is read back by its name', () => {
  assert.deepEqual(daysOf('week', today), { from: '2026-02-24', to: '' })
  for (const s of ['any', 'week', 'month', 'year', 'custom'] as const) assert.equal(stretchOf(daysOf(s, today), today), s)
  /* The same link on another day is that day and no longer a week. */
  assert.equal(stretchOf(daysOf('week', today), '2026-03-05'), 'custom')
  assert.equal(stretchOf({ from: '', to: today }, today), 'custom')
})

test('the days go as this device’s midnights, the last day whole', () => {
  const at = instants({ from: '2026-02-28', to: '2026-02-28' })
  assert.equal(new Date(at.since!).getHours(), 0)
  assert.equal(new Date(at.until!).getDate(), 1)
  assert.deepEqual(instants({ from: '', to: '' }), {})
})
