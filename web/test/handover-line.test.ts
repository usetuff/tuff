import { test } from 'node:test'
import assert from 'node:assert/strict'

/* Kept before the client is read: it asks the browser for these as it loads. */
const g = globalThis as Record<string, unknown>
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }

const { alsoSaid, verb, whereIn } = await import('../src/data/said.js')

/* An agent's open tasks given to somebody as it was disconnected are one
   line of a project's feed, one phrase. */
const line = (tasks: number) => ({
  id: '1',
  action: 'task.handover',
  actor_id: '2',
  actor_name: 'Dana',
  origin: 'web',
  at: '2026-12-29T09:00:00Z',
  object_type: null,
  object_id: null,
  object_title: null,
  object_number: null,
  meta: { tasks, taken_off: 'Claude', given_to: 'Helper' },
})

test('an agent’s tasks handed over read as one phrase, under Tasks', () => {
  assert.equal(`${verb(line(4))} ${alsoSaid(line(4))}`, 'handed over 4 open tasks from Claude to Helper')
  assert.equal(alsoSaid(line(1)), '1 open task from Claude to Helper')
  assert.equal(whereIn(line(4)), 'tasks')
})
