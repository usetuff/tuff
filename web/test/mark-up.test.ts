import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markedName, pathOf } from '../src/ui/markUp.jsx'

test('a press that went nowhere draws nothing, and a stroke is its own shape', () => {
  assert.equal(
    pathOf(
      'box',
      [
        { x: 10, y: 10 },
        { x: 11, y: 11 },
      ],
      4,
    ),
    null,
  )
  assert.equal(pathOf('pen', [{ x: 10, y: 10 }], 4), null)
  assert.equal(
    pathOf(
      'box',
      [
        { x: 10, y: 20 },
        { x: 110, y: 60 },
      ],
      4,
    ),
    'M10 20H110V60H10Z',
  )
  assert.equal(
    pathOf(
      'pen',
      [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
        { x: 5, y: 6 },
      ],
      4,
    ),
    'M1 2L3 4L5 6',
  )
  assert.match(
    pathOf(
      'arrow',
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      4,
    )!,
    /^M0 0L100 0M[\d. -]+L100 0L[\d. -]+$/,
  )
})

test('the marked picture is named after the one it was', () => {
  assert.equal(markedName('Shot 1.png', 'image/png'), 'Shot 1-marked.png')
  assert.equal(markedName('Shot-marked.png', 'image/png'), 'Shot-marked.png')
  assert.equal(markedName('photo.jpeg', 'image/jpeg'), 'photo-marked.jpg')
  assert.equal(markedName('anim.webp', 'image/png'), 'anim-marked.png')
})
