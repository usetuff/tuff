import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_HANDOVER_MOST, type PersonInWorkspace } from '@tracker/shared-schema'
import { leavingWith } from '../src/data/leaving.js'

/* The window that disconnects an agent sends what it shows. */
const who = (actor_id: string, name: string) => ({ actor_id, name, avatar_url: null }) as unknown as PersonInWorkspace
const [helper, sam] = [who('h', 'Helper'), who('s', 'Sam')]
const some = { tasks: 3, scheduled: 1 }
const sent = (r: ReturnType<typeof leavingWith>) => [r.taker?.name ?? null, r.init.body ? (JSON.parse(r.init.body) as unknown) : null]

test('whoever is chosen is shown and sent, and nobody is neither', () => {
  assert.deepEqual(sent(leavingWith(some, [helper, sam], helper)), ['Helper', { hand_to: 'h' }])
  assert.deepEqual(sent(leavingWith(some, [helper, sam], null)), [null, null])
  assert.equal(leavingWith(some, [helper], null).init.method, 'DELETE')
})

test('somebody chosen who has gone from the list since is still shown and still sent', () => {
  assert.deepEqual(sent(leavingWith(some, [sam], helper)), ['Helper', { hand_to: 'h' }])
  assert.deepEqual(sent(leavingWith(some, [], helper)), ['Helper', { hand_to: 'h' }])
  assert.deepEqual(sent(leavingWith(null, [], helper)), ['Helper', { hand_to: 'h' }], 'where the number was not read, too')
})

test('renamed while the window is open, they are shown as they are now', () => {
  assert.deepEqual(sent(leavingWith(some, [who('h', 'Coder')], helper)), ['Coder', { hand_to: 'h' }])
})

test('more tasks than one press gives: no choice is offered, and one made before the number came is still shown and sent', () => {
  const at = (tasks: number, picked: PersonInWorkspace | null) => leavingWith({ tasks, scheduled: 0 }, [helper], picked)
  assert.equal(at(AGENT_HANDOVER_MOST, null).many, false)
  assert.equal(at(AGENT_HANDOVER_MOST + 1, null).many, true)
  assert.deepEqual(sent(at(AGENT_HANDOVER_MOST + 1, null)), [null, null])
  /* Pressed as it stands, the server refuses it and says why. */
  assert.equal(at(AGENT_HANDOVER_MOST + 1, helper).many, false)
  assert.deepEqual(sent(at(AGENT_HANDOVER_MOST + 1, helper)), ['Helper', { hand_to: 'h' }])
})
