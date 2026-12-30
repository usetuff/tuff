import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chainKeys, inOrder, pinKey, type Task } from '../src/ui/tasks/model.js'

/* Where a pinned task stands before the server answers. */

const task = (id: string, sort_key: string, more: Partial<Task> = {}) =>
  ({ id, title: id, list_id: 'L', parent_id: null, sort_key, pinned_at: null, priority: null, due_on: null, ...more }) as unknown as Task
const at = '2026-12-30T00:00:00Z'
const keyed = (rows: Task[]) => [...rows].sort((a, b) => (a.sort_key < b.sort_key ? -1 : 1)).map((t) => t.id)

test('pinned goes over all, and let go it is the first under what is still pinned', () => {
  const rows = [task('a', 'a0', { pinned_at: at }), task('b', 'a1'), task('c', 'a2')]
  const up = pinKey(rows, rows[2]!, true)
  assert.ok(up < 'a0')
  const two = [rows[0]!, rows[1]!, { ...rows[2]!, pinned_at: at, sort_key: up }]
  const down = pinKey(two, two[2]!, false)
  assert.ok(down > 'a0' && down < 'a1', down)
})

test('a card dropped at the head lands under the pinned, and a pinned one stays among them', () => {
  const rows = [task('p', 'a0', { pinned_at: at }), task('q', 'a1', { pinned_at: at }), task('b', 'a2'), task('c', 'a3')]
  const drop = (id: string, after: string | null) => {
    const keys = chainKeys(rows, 'L', [rows.find((t) => t.id === id)!], after)
    return keyed(rows.map((t) => (keys.has(t.id) ? { ...t, sort_key: keys.get(t.id)! } : t)))
  }
  assert.deepEqual(drop('c', null), ['p', 'q', 'c', 'b'])
  assert.deepEqual(drop('q', null), ['q', 'p', 'b', 'c'])
  assert.deepEqual(drop('p', 'c'), ['q', 'p', 'b', 'c'])
  assert.deepEqual(drop('b', 'c'), ['p', 'q', 'c', 'b'])
})

test('pinned first whatever it is sorted by, and either way up', () => {
  const rows = [task('a', 'a1'), task('z', 'a0', { pinned_at: at }), task('m', 'a2')]
  assert.deepEqual(
    inOrder(rows, 'title', 'asc').map((t) => t.id),
    ['z', 'a', 'm'],
  )
  assert.deepEqual(
    inOrder(rows, 'title', 'desc').map((t) => t.id),
    ['z', 'm', 'a'],
  )
})
