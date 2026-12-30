import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Chart, drawChart, HUES, type Look, numberOf, readChart, ticks } from '../src/data/chart.js'

/* A table drawn as a chart. */

const look: Look = {
  ground: '#ececee',
  ink: '#111111',
  muted: '#666666',
  rule: '#d2d2d7',
  hues: HUES.light,
  font: 'system-ui',
  say: (n) => String(n),
  other: 'Other',
  wide: (t, size) => [...t].length * size * 0.55,
}
const read = (code: string): Chart => {
  const c = readChart(code)
  assert.ok(!('why' in c), `not a chart: ${JSON.stringify(c)}`)
  return c
}
const why = (code: string) => {
  const c = readChart(code)
  assert.ok('why' in c, 'drawn, and should not be')
  return c
}
/** Every number the picture is drawn with, and that none is NaN. */
const drawn = (code: string, width = 640) => {
  const { svg, height } = drawChart(read(code), look, width)
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/)
  assert.ok(height > 0 && Number.isInteger(height))
  return svg
}

test('a table is read by commas, tabs, semicolons and a Markdown table alike', () => {
  const same = [
    'bar: Done\nWeek, A, B\n50, 1200, 2.5\n51, 3, 4',
    'bar: Done\nWeek\tA\tB\n50\t1,200\t2.5\n51\t3\t4',
    'bar: Done\nWeek;A;B\n50;1 200;2,5\n51;3;4',
    'BAR: Done\n\n| Week | A | B |\n| --- | ---: | --- |\n| 50 | 1,200 | 2.5 |\n| 51 | 3 | 4 |',
  ].map(read)
  for (const c of same) assert.deepEqual(c, same[0])
  assert.deepEqual(same[0]?.values, [
    [1200, 2.5],
    [3, 4],
  ])
  assert.deepEqual(read('bar\nWho, Hours\n"Li, Mei", 3').rows, ['Li, Mei'])
})

test('a number is read as people write one, and a word is none', () => {
  for (const [cell, n] of [
    ['1,234', 1234],
    ['1.234.567', 1234567],
    ['1.234,5', 1234.5],
    ['1,234.5', 1234.5],
    ['12,5', 12.5],
    ['-3', -3],
    ['−3', -3],
    ['-$3', -3],
    ['.5', 0.5],
    ['0', 0],
  ] as const)
    assert.equal(numberOf(cell)?.n, n, cell)
  for (const cell of ['ten', '1-2', '1e999', '12 weeks', '3/4', '']) assert.equal(numberOf(cell), undefined, cell)
  const c = read('line: Cost\nDay, Spend\nMon, $4\nTue, $5.50')
  assert.deepEqual([c.before, c.after], ['$', ''])
  assert.equal(read('bar\nA, B\nx, 40%\ny, 5').after, '', 'only a sign every number has')
})

test('what is no chart says why', () => {
  assert.equal(why('').why, 'kind')
  assert.equal(why('barley: x\na,b\nc,1').why, 'kind')
  assert.equal(why('bar: Only a title').why, 'rows')
  assert.equal(why('bar\nA, B').why, 'rows')
  assert.equal(why('bar\nA\n1').why, 'rows')
  assert.equal(why('bar\nA, B\nx,').why, 'rows', 'nothing but gaps')
  assert.deepEqual(why('bar\nA, B\nx, soon'), { why: 'number', cell: 'soon' })
  assert.equal(why('pie\nA, B\nx, -1').why, 'below')
  assert.equal(why('pie\nA, B\nx, 0').why, 'rows')
  assert.equal(why(`bar\n${'A,'.repeat(9)}B\nx${',1'.repeat(9)}`).why, 'many')
  assert.equal(why(`line\nA, B\n${'x, 1\n'.repeat(367)}`).why, 'many')
  assert.equal(why(`row\nA, B\n${'x, 1\n'.repeat(41)}`).why, 'many')
  assert.equal(why(`bar\n${'x'.repeat(50_000)}`).why, 'many')
})

test('every kind is drawn, wide and for a phone, with gaps, zeros and numbers below zero', () => {
  for (const width of [640, 320])
    for (const kind of ['bar', 'stacked', 'row', 'line', 'area']) {
      drawn(`${kind}: T\nA, B, C\nx, 1, -2\ny, , 0\nz, 3, 4`, width)
      drawn(`${kind}\nA, B\nx, 0`, width)
      drawn(`${kind}\nA, B\nx, 5`, width)
      drawn(`${kind}\nA, B\nx, -5\ny, -900000000000000`, width)
    }
  for (const width of [640, 320]) {
    drawn('pie: T\nA, B\nx, 1\ny, 3', width)
    drawn('pie\nA, B\nx, 7', width)
  }
  drawn(`line\nA, B\n${Array.from({ length: 366 }, (_, i) => `day ${i}, ${i}`).join('\n')}`)
})

test('an empty cell breaks a line, and does not fall to zero', () => {
  const paths = (code: string) => (drawn(code).match(/stroke-width="2" stroke-linejoin/g) ?? []).length
  assert.equal(paths('line\nA, B\na, 1\nb, 2\nc, 3\nd, 4'), 1)
  assert.equal(paths('line\nA, B\na, 1\nb, 2\nc,\nd, 4\ne, 5'), 2)
})

test('a pie’s ninth part and the ones after are one', () => {
  const svg = drawn(`pie\nA, B\n${Array.from({ length: 12 }, (_, i) => `part${i}, ${i + 1}`).join('\n')}`)
  assert.match(svg, />Other</)
  assert.match(svg, />part11</)
  assert.doesNotMatch(svg, />part0</)
  assert.equal((svg.match(/rx="2"/g) ?? []).length, 8)
})

test('an axis is marked at clean numbers that hold the data', () => {
  assert.deepEqual(ticks(0, 20), [0, 5, 10, 15, 20])
  assert.deepEqual(ticks(0, 0.3), [0, 0.1, 0.2, 0.3])
  for (const [a, b] of [
    [0, 7],
    [-13, 40],
    [0, 1],
    [0.001, 0.0011],
    [0, 1e15],
    [5, 5],
  ] as const) {
    const t = ticks(a, b)
    assert.ok((t[0] ?? 1) <= a && (t.at(-1) ?? 0) >= b, `${a}…${b}: ${t}`)
    assert.ok(t.length >= 2 && t.length <= 8, String(t.length))
  }
})

test('whatever is written in a cell is words in the picture, never markup', () => {
  const bad = '</text><script>alert(1)</script>'
  for (const kind of ['bar', 'row', 'line', 'pie']) {
    const svg = drawn(`${kind}: ${bad}" onload="x\n"${bad}", "a&b<c>"\n"${bad}\u0000\ud800", 1\nok, 2`)
    assert.doesNotMatch(svg, /<script|onload="|&(?!#\d+;)|\u0000|\ud800/)
    assert.doesNotThrow(() => encodeURIComponent(svg))
  }
})
