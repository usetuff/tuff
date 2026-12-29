import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Schema } from '@tiptap/pm/model'
import { type Description, describing, doneDescribing, type Said } from '../src/ui/taskDetail/describing.js'
import { docOf } from '../src/ui/editor/rebase.js'

/*
 * A task's description kept while somebody else writes in it —
 * `docs/specs/task-screen.md`, "Two people in one description". The server
 * here is the server's own merge.
 */
const { mergedBody } = (await import(new URL('../../server/src/bodyMerge.ts', import.meta.url).href)) as {
  mergedBody: (stored: unknown, base: unknown, sent: unknown) => { body: unknown; changed: boolean; conflicts: number }
}

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*' },
    codeBlock: { group: 'block', content: 'text*', code: true },
    text: {},
  },
})
const p = (text: string) => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) })
const body = (...lines: string[]) => ({ type: 'doc', content: lines.map(p) })
const code = (text: string) => ({ type: 'codeBlock', content: [{ type: 'text', text }] })
const blocks = (...content: unknown[]) => ({ type: 'doc', content })
const lines = (b: unknown) => {
  const out: string[] = []
  docOf(schema, b).forEach((n) => out.push(n.textContent))
  return out
}
class No extends Error {}

/** A task on the server, and what its door was asked. */
function server(first: unknown) {
  const s = {
    stored: first,
    fail: null as null | 'before' | 'after' | 'refused',
    reads: 0,
    sends: 0,
    /** Run once, as the next save reaches the server and before it is answered. */
    meanwhile: null as null | (() => void),
    door: {
      read: async () => {
        s.reads++
        if (s.fail === 'before') throw new Error('offline')
        return structuredClone(s.stored)
      },
      send: async (sent: unknown, base: unknown): Promise<Said> => {
        s.sends++
        await Promise.resolve()
        if (s.fail === 'before') throw new Error('offline')
        if (s.fail === 'refused') throw new No()
        const m = mergedBody(s.stored, structuredClone(base ?? {}), structuredClone(sent))
        s.stored = structuredClone(m.body)
        s.meanwhile?.()
        s.meanwhile = null
        if (s.fail === 'after') throw new Error('the answer was lost')
        return { body: structuredClone(m.body), conflicts: m.conflicts }
      },
      last: (sent: unknown, base: unknown) => void s.door.send(sent, base).catch(() => {}),
      refused: (e: unknown) => e instanceof No,
    },
    says: () => lines(s.stored),
  }
  return s
}
let nth = 0
function opened(s: ReturnType<typeof server>): Description {
  const d = describing(`task-${++nth}`, s.door)
  d.heard(structuredClone(s.stored))
  return d
}
const type = (d: Description, was: unknown, now: unknown) => d.typed(schema, () => was, now)

test('leaving a description nobody typed in sends nothing', async () => {
  const s = server(body('One'))
  const d = opened(s)
  assert.equal(await d.keep(), true)
  type(d, body('One'), body('One, x'))
  type(d, body('One, x'), body('One'))
  assert.equal(await d.keep(), true)
  assert.equal(s.sends, 0, 'nor one typed in and put back')
  assert.equal(d.news(), null)
})

test('what somebody else wrote meanwhile stays, and is what the screen draws next', async () => {
  const s = server(body('One', 'Two'))
  const d = opened(s)
  s.stored = body('One', 'Theirs', 'Two')
  type(d, body('One', 'Two'), body('One and mine', 'Two'))
  assert.equal(await d.keep(), true)
  assert.equal(d.unsaved, false)
  assert.deepEqual(s.says(), ['One and mine', 'Theirs', 'Two'])
  assert.deepEqual(lines(d.news()), ['One and mine', 'Theirs', 'Two'])
  assert.deepEqual([s.sends, s.reads], [1, 0], 'one request: its answer is the read')
  /* Typed on, on a screen that still shows the words without theirs. */
  type(d, body('One and mine', 'Two'), body('One and mine', 'Two, again'))
  await d.keep()
  assert.deepEqual(s.says(), ['One and mine', 'Theirs', 'Two, again'])
})

test('two in one paragraph: theirs, then mine beside it', async () => {
  const s = server(body('Shared', 'Last'))
  const d = opened(s)
  s.stored = body('Shared, hers', 'Last')
  type(d, body('Shared', 'Last'), body('Shared, his', 'Last'))
  assert.equal(await d.keep(), true)
  const all = s.says().join(' ')
  assert.match(all, /hers/)
  assert.match(all, /his/)
  assert.equal(s.says().at(-1), 'Last')
})

test('typed while a save is on its way: kept the next time it is asked, and not before', async () => {
  const s = server(body('One'))
  const d = opened(s)
  type(d, body('One'), body('One a'))
  const first = d.keep()
  type(d, body('One a'), body('One ab'))
  assert.equal(await first, false)
  assert.equal(d.unsaved, true)
  assert.deepEqual(s.says(), ['One a'])
  const second = d.keep()
  type(d, body('One ab'), body('One abc'))
  void d.keep()
  assert.equal(await second, true)
  assert.deepEqual(s.says(), ['One abc'])
})

test('a save that failed keeps the words, and the next one sends them once', async () => {
  const s = server(body('One'))
  const d = opened(s)
  s.fail = 'before'
  type(d, body('One'), body('One', 'Mine'))
  assert.equal(await d.keep(), false)
  assert.deepEqual(lines(d.words), ['One', 'Mine'])
  s.fail = 'after'
  assert.equal(await d.keep(), false, 'the answer was lost, so it is not known')
  s.fail = null
  assert.equal(await d.keep(), true)
  assert.deepEqual(s.says(), ['One', 'Mine'])
  s.fail = 'refused'
  type(d, body('One', 'Mine'), body('One', 'Mine too'))
  assert.equal(await d.keep(), false)
  s.fail = null
  assert.equal(await d.keep(), true)
  assert.deepEqual(s.says(), ['One', 'Mine too'])
})

test('a task left with words the server did not take opens on them again', async () => {
  const s = server(body('One'))
  const d = opened(s)
  s.fail = 'before'
  type(d, body('One'), body('One', 'Mine'))
  doneDescribing(d)
  await d.keep()
  const again = describing(d.id, s.door)
  assert.equal(again, d)
  assert.deepEqual(lines(again.words), ['One', 'Mine'])
  s.fail = null
  s.stored = body('Theirs', 'One')
  assert.equal(await again.keep(), true)
  assert.deepEqual(s.says(), ['Theirs', 'One', 'Mine'])
  assert.notEqual(describing(d.id, s.door), d, 'and nothing is held once it is kept')
})

test('the page closed: the words go with it, and a page brought back does not send them twice', async () => {
  const s = server(body('One'))
  const d = opened(s)
  s.stored = body('One', 'Theirs')
  type(d, body('One'), body('Mine', 'One'))
  d.close()
  await new Promise((r) => setTimeout(r))
  assert.deepEqual(s.says(), ['Mine', 'One', 'Theirs'])
  assert.equal(await d.keep(), true)
  assert.deepEqual(s.says(), ['Mine', 'One', 'Theirs'])
  d.close()
  assert.equal(s.sends, 1, 'nothing left to go')
})

test('closed with a save on its way', async () => {
  const s = server(body('One'))
  const d = opened(s)
  type(d, body('One'), body('One', 'First'))
  const going = d.keep()
  await Promise.resolve()
  type(d, body('One', 'First'), body('One', 'First', 'Second'))
  d.close()
  await going
  await new Promise((r) => setTimeout(r))
  assert.deepEqual(s.says(), ['One', 'First', 'Second'])
})

test('a task that had no description', async () => {
  for (const none of [null, {}]) {
    const s = server(none)
    const d = opened(s)
    type(d, body(''), body('First words'))
    assert.equal(await d.keep(), true)
    assert.deepEqual(s.says().filter(Boolean), ['First words'])
  }
})

test('opened on what the device remembers, before the server has said anything', async () => {
  const s = server(body('One, newer', 'Two'))
  const d = describing(`task-${++nth}`, s.door)
  d.opened(body('One', 'Two'))
  type(d, body('One', 'Two'), body('One', 'Two, mine'))
  assert.equal(await d.keep(), true)
  assert.deepEqual(s.says(), ['One, newer', 'Two, mine'])
})

test('the empty line the editor keeps under a last block of code is not a change, and what is written on it is kept', async () => {
  for (const stored of [blocks(p('Trace'), code('at x')), blocks(p('Trace'), code('at x'), p(''))]) {
    const s = server(stored)
    const d = opened(s)
    const shown = blocks(p('Trace'), code('at x'), p(''))
    /* A word typed and taken back: the line is all that is left of it. */
    type(d, shown, shown)
    assert.equal(await d.keep(), true)
    assert.equal(s.sends, 0)
    type(d, shown, blocks(p('Trace'), code('at x'), p('Seen twice')))
    assert.equal(await d.keep(), true)
    assert.deepEqual(s.says(), ['Trace', 'at x', 'Seen twice'])
  }
  /* And beside what somebody else wrote meanwhile. */
  const s = server(blocks(p('Trace'), code('at x')))
  const d = opened(s)
  s.stored = blocks(p('Theirs'), p('Trace'), code('at x'))
  type(d, blocks(p('Trace'), code('at x'), p('')), blocks(p('Trace'), code('at x'), p('Seen twice')))
  assert.equal(await d.keep(), true)
  assert.deepEqual(s.says(), ['Theirs', 'Trace', 'at x', 'Seen twice'])
})
