import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pastTheirShare } from '../src/data/memory.js'

/*
 * What is kept on the disk is held to a share per kind — `data/memory.ts`.
 * Counted together, the tasks My Tasks writes at every start pushed out the
 * rooms, and the chat opened empty after a reload.
 */
const many = (kind: string, n: number) => Array.from({ length: n }, (_, i) => `me:ws|${kind}:${i}`)
const left = (order: string[]) => {
  const gone = pastTheirShare(order)
  return order.filter((k) => !gone.has(k))
}

test('a hundred and forty tasks leave an older room where it was', () => {
  const room = ['me:ws|room-messages:a', 'me:ws|room-members:a']
  const kept = left([...room, ...many('task', 140)])
  assert.deepEqual(kept.slice(0, 2), room)
})

test('the oldest of a kind go first', () => {
  const tasks = many('task', 45)
  assert.deepEqual(left(tasks), tasks.slice(5))
})

test('the whole of it stays bounded, whatever was opened', () => {
  const kinds = [
    'task',
    'file',
    'post',
    'person',
    'history',
    'activity',
    'room-messages',
    'room-members',
    'candidates',
    'calendar',
    'my-calendar',
    'run-window',
  ]
  assert.equal(left(kinds.flatMap((k) => many(k, 200))).length, 120)
})
