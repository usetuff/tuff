import { test } from 'node:test'
import assert from 'node:assert/strict'
import { labelsSent, peopleSent, saysWho } from '../src/data/sets.js'
import { setSeveral } from '../src/data/several.js'

/* What a press on labels or people sends: what it changed, and not the
   whole set as this screen last saw it. */
const l = (...ids: string[]) => ids.map((id) => ({ id }))

test('labels: what went on and what came off', () => {
  assert.deepEqual(labelsSent(l('a', 'b'), l('a', 'b', 'c')), { labels_add: ['c'] })
  assert.deepEqual(labelsSent(l('a', 'b'), l('b')), { labels_remove: ['a'] })
  assert.deepEqual(labelsSent(l('a', 'b'), l('b', 'c')), { labels_add: ['c'], labels_remove: ['a'] })
  assert.deepEqual(labelsSent(l('a'), l('a')), {})
})

test('people where a task may have several: the change alone', () => {
  setSeveral('many', true)
  assert.deepEqual(peopleSent(['a'], ['a', 'b'], 'many'), { assignee_ids_add: ['b'] })
  assert.deepEqual(peopleSent(['a', 'b'], ['b'], 'many'), { assignee_ids_remove: ['a'] })
  assert.deepEqual(peopleSent(['a', 'b'], ['b', 'a'], 'many'), { assignee_ids: ['b', 'a'] }, 'an order is the whole of it')
  assert.deepEqual(peopleSent(['a', 'b'], ['c', 'a', 'b'], 'many'), { assignee_ids: ['c', 'a', 'b'] })
})

test('people where a task has one: a pick is the answer, and taking off takes off that one', () => {
  setSeveral('one', false)
  assert.deepEqual(peopleSent(['a'], ['b'], 'one'), { assignee_ids: ['b'] })
  assert.deepEqual(peopleSent([], ['b'], 'one'), { assignee_ids: ['b'] })
  assert.deepEqual(peopleSent(['a'], [], 'one'), { assignee_ids_remove: ['a'] })
  assert.deepEqual(peopleSent([], [], 'one'), {})
})

test('whether it says who', () => {
  assert.equal(saysWho({ list_id: 'x' }), false)
  for (const sent of [{ assignee_ids: [] }, { assignee_ids_add: ['a'] }, { assignee_ids_remove: ['a'] }]) assert.equal(saysWho(sent), true)
})
