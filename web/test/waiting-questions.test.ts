import { test } from 'node:test'
import assert from 'node:assert/strict'
import { questionsIn } from '../src/data/needsYou.js'

/* An agent's question in a conversation. */

test('Needs you holds the questions of tasks and of conversations, newest first', () => {
  const read = {
    questions: [
      { id: 'task-new', created_at: '2026-12-30T12:00:00Z' },
      { id: 'task-old', created_at: '2026-12-30T09:00:00Z' },
    ],
    room_questions: [{ id: 'room', conversation_id: 'c', created_at: '2026-12-30T10:00:00Z' }],
  } as unknown as Parameters<typeof questionsIn>[0]
  assert.deepEqual(
    questionsIn(read).map((q) => q.id),
    ['task-new', 'room', 'task-old'],
  )
  /* A server from before conversations asked. */
  assert.deepEqual(questionsIn({}), [])
})
