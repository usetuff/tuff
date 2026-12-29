import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EDGE_HOLD, edgeHold } from '../src/ui/tasks/edgeHold.js'

test('an edge scrolls once the hand has been still at it, and until it leaves', () => {
  const hold = edgeHold()
  assert.equal(hold(0, 500, 0), 0)
  assert.equal(hold(12, 600, 10), 0, 'as it arrives')
  assert.equal(hold(12, 603, 10 + EDGE_HOLD - 1), 0)
  assert.equal(hold(12, 603, 10 + EDGE_HOLD), 12)
  assert.equal(hold(12, 640, 11 + EDGE_HOLD), 12, 'moving along it once it runs')
  assert.equal(hold(0, 500, 12 + EDGE_HOLD), 0)
  assert.equal(hold(12, 600, 13 + EDGE_HOLD), 0, 'come back: held again')
})

test('a hand on its way through the edge does not scroll it', () => {
  const hold = edgeHold()
  for (let i = 0; i < 40; i++) assert.equal(hold(12, 600 + i * 10, i * 100), 0)
})

test('from one edge to the other is a new hold', () => {
  const hold = edgeHold()
  hold(12, 600, 0)
  assert.equal(hold(12, 600, 400), 12)
  assert.equal(hold(-12, 10, 401), 0)
  assert.equal(hold(-12, 10, 701), -12)
})
