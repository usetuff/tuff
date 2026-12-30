import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrivedSince, seenNow } from '../src/ui/tasks/arrivals.js'

const t = (id: string, created_at: string) => ({ id, created_at })

test('only what was made since the last look comes in', () => {
  const first = [t('a', '2026-12-01T00:00:00Z'), t('b', '2026-12-02T00:00:00Z')]
  assert.deepEqual(arrivedSince(null, 'p', first), [], 'the first read is not news')
  const seen = seenNow(null, 'p', first)
  const older = t('old', '2026-11-01T00:00:00Z')
  const made = t('c', '2026-12-03T00:00:00Z')
  assert.deepEqual(arrivedSince(seen, 'p', [...first, older, made]), ['c'], 'another page is not news')
  assert.deepEqual(arrivedSince(seen, 'q', [made]), [], 'nor is another project')
  seenNow(seen, 'p', [...first, older, made])
  assert.deepEqual(arrivedSince(seen, 'p', [made]), [], 'and once is enough')
  const many = Array.from({ length: 13 }, (_, i) => t(`m${i}`, '2026-12-04T00:00:00Z'))
  assert.deepEqual(arrivedSince(seen, 'p', many), [], 'an import does not flicker')
})
