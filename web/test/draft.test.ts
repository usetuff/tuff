import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as Y from 'yjs'
import { type Node, Schema } from '@tiptap/pm/model'
import { type Answer, Draft, type Kept } from '../src/ui/editor/draft.js'
import { docOf, rebased, sameWords, stateOf, writeInto } from '../src/ui/editor/handover.js'

/*
 * Words typed while a document's room does not answer, saved through
 * `PATCH` beside somebody writing in the room.
 * The server here is the server's own merge, on a state
 * of its own.
 */

type Yjson = {
  mergeInto: (doc: Y.Doc, base: unknown, theirs: unknown) => { changed: boolean; conflicts: number }
  bodyOf: (doc: Y.Doc) => unknown
  stateFrom: (body: unknown) => Uint8Array
}
const { mergeInto, bodyOf, stateFrom } = (await import(new URL('../../server/src/yjson.ts', import.meta.url).href)) as Yjson

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*', attrs: { blockId: { default: null } } },
    bulletList: { group: 'block', content: 'listItem+', attrs: { blockId: { default: null } } },
    codeBlock: {
      group: 'block',
      content: 'text*',
      code: true,
      attrs: { language: { default: null }, wrap: { default: false }, blockId: { default: null } },
    },
    orderedList: { group: 'block', content: 'listItem+', attrs: { start: { default: 1 }, blockId: { default: null } } },
    listItem: { content: 'paragraph+' },
    text: {},
  },
  marks: { bold: {} },
})
const p = (text: string) => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) })
const body = (...lines: string[]) => ({ type: 'doc', content: lines.map(p) })
const lines = (b: unknown) => {
  const out: string[] = []
  docOf(schema, b).forEach((n) => out.push(n.textContent))
  return out
}

class Stale extends Error {
  constructor(readonly now: Answer) {
    super('stale')
  }
}

/** The document on the server: people in the room write into `room`, the page reads and sends. */
function server(first: unknown, kept = 10) {
  const room = new Y.Doc()
  Y.applyUpdate(room, stateFrom(first))
  let rev = 1
  let version = 1
  let stored = bodyOf(room)
  const revs = new Map<number, unknown>([[1, stored]])
  const s = {
    room,
    fail: null as null | 'before' | 'after',
    large: false,
    reads: 0,
    sends: 0,
    /** Somebody in the room writes: the live state moves, and its body is stored with no new revision. */
    writes(change: (d: Node) => Node, store = true) {
      writeInto(room, change(stateOf(room, schema)!))
      if (store) stored = bodyOf(room)
    },
    says: () => lines(bodyOf(room)),
    version: () => version,
    wire: {
      read: async (): Promise<Answer> => {
        s.reads++
        return structuredClone({ body: stored, rev })
      },
      send: async (sent: unknown, at: Answer): Promise<Kept> => {
        s.sends++
        assert.ok(at.body, 'a body is never sent without saying what it was written on')
        if (s.fail === 'before') throw new Error('offline')
        /* A body too large to go twice says only its revision, as it always did. */
        const read = s.large ? revs.get(at.rev!) : at.body
        if (read === undefined) throw new Stale(structuredClone({ body: stored, rev }))
        const { changed, conflicts } = mergeInto(room, structuredClone(read), structuredClone(sent))
        stored = bodyOf(room)
        /* Nothing of it went in: no version, and what the people have is stored. */
        if (!changed && !s.large) return { version, rev, conflicts }
        rev++
        version++
        revs.set(rev, stored)
        revs.delete(rev - kept)
        if (s.fail === 'after') throw new Error('the answer was lost')
        return { version, rev, conflicts }
      },
      newer: (e: unknown) => (e instanceof Stale ? e.now : null),
      refused: (e: unknown) => e instanceof Stale,
    },
  }
  return s
}

const at = (d: Node, line: number) => {
  let pos = 0
  for (let i = 0; i < line; i++) pos += d.child(i).nodeSize
  return pos
}
const edit = (d: Node, line: number, to: string): Node =>
  d.replace(at(d, line) + 1, at(d, line) + 1 + d.child(line).content.size, docOf(schema, body(to)).slice(1, to.length + 1))
const insert = (d: Node, line: number, text: string): Node =>
  docOf(schema, { type: 'doc', content: [...lines(d.toJSON()).slice(0, line).map(p), p(text), ...lines(d.toJSON()).slice(line).map(p)] })

test('a second save does not take out what somebody else wrote before the first', async () => {
  const s = server(body('One', 'Two'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  d.begin(first.body)
  s.writes((n) => insert(n, 1, 'Theirs'))
  await d.save(schema, body('One and mine', 'Two'))
  assert.deepEqual(s.says(), ['One and mine', 'Theirs', 'Two'])
  await d.save(schema, body('One and mine, more', 'Two'))
  assert.deepEqual(s.says(), ['One and mine, more', 'Theirs', 'Two'])
})

test('a place somebody else is writing in keeps their words and gets these, and nothing else goes', async () => {
  const s = server(body('Shared', 'Other', 'Last'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  d.begin(first.body)
  s.writes((n) => insert(edit(n, 0, 'Shared theirs'), 3, 'New from them'))
  await d.save(schema, body('Shared mine', 'Other', 'Last'))
  const said = s.says()
  assert.equal(said.length, 4)
  assert.match(said[0]!, /theirs/)
  assert.match(said[0]!, /mine/)
  assert.deepEqual(said.slice(1), ['Other', 'Last', 'New from them'])
})

test('typed on a copy kept from before, everything written since stays', async () => {
  const yesterday = body('One', 'Two', 'Three', 'Four', 'Five')
  const s = server(yesterday)
  s.writes((n) => insert(edit(edit(n, 0, 'One, changed'), 4, 'Five, changed'), 5, 'Six'))
  await s.wire.send(bodyOf(s.room), { body: yesterday })
  const d = new Draft(s.wire).opened(yesterday)
  d.begin(yesterday)
  await d.save(schema, body('One', 'Two', 'Three!', 'Four', 'Five'))
  assert.deepEqual(s.says(), ['One, changed', 'Two', 'Three!', 'Four', 'Five, changed', 'Six'])
})

test('typed on a copy kept from before and closed before any answer, it is written and nothing else goes', async () => {
  const yesterday = body('One', 'Two', 'Three')
  const s = server(yesterday)
  s.writes((n) => insert(edit(n, 0, 'One, changed'), 3, 'Four'))
  const d = new Draft(s.wire).opened(yesterday)
  d.begin(yesterday)
  const out = d.last(schema, body('One', 'Two', 'Three and mine'))!
  await s.wire.send(out.body, out.at)
  assert.deepEqual(s.says(), ['One, changed', 'Two', 'Three and mine', 'Four'])
})

test('a page brought back after it closed counts what it sent, through either door', async () => {
  for (const landed of [true, false]) {
    for (const door of ['patch', 'room'] as const) {
      const s = server(body('One'))
      const d = new Draft(s.wire)
      const first = await s.wire.read()
      d.heard(first)
      d.begin(first.body)
      const out = d.last(schema, body('One two'))!
      if (landed) await s.wire.send(out.body, out.at)
      if (door === 'patch') await d.save(schema, body('One two three'))
      else writeInto(s.room, d.onto(docOf(schema, body('One two three')), stateOf(s.room, schema)!).doc)
      assert.deepEqual(s.says(), ['One two three'], `${landed} ${door}`)
    }
  }
})

test('a page closed with a save on its way and brought back: whichever of the two landed, every word is there once', async () => {
  for (const first of [true, false]) {
    for (const second of [true, false]) {
      for (const door of ['patch', 'room'] as const) {
        const s = server(body('One'))
        const d = new Draft(s.wire)
        const read = await s.wire.read()
        d.heard(read)
        d.begin(read.body)
        const { send } = s.wire
        let answer = () => {}
        s.wire.send = (b, at) =>
          new Promise((ok, no) => {
            answer = () => (first ? ok(send(b, at)) : no(new Error('offline')))
          })
        const saving = d.save(schema, body('One two'))
        await Promise.resolve()
        const out = d.last(schema, body('One two three'))!
        answer()
        await saving
        s.wire.send = send
        if (second) await send(out.body, out.at)
        assert.equal(d.has(body('One two three')), false)
        if (door === 'patch') await d.save(schema, body('One two three four'))
        else writeInto(s.room, d.onto(docOf(schema, body('One two three four')), stateOf(s.room, schema)!).doc)
        assert.deepEqual(s.says(), ['One two three four'], `${first} ${second} ${door}`)
      }
    }
  }
})

test('a page closed twice with one save on its way, and one closed after a lost answer: every word is there once', async () => {
  /* Which of the three landed: the save in the air, the first closing, the second. */
  for (const landed of [0, 1, 2, 3, 4, 5, 6, 7]) {
    for (const door of ['patch', 'room'] as const) {
      const s = server(body('One'))
      const d = new Draft(s.wire)
      const read = await s.wire.read()
      d.heard(read)
      d.begin(read.body)
      const { send } = s.wire
      let answer = () => {}
      s.wire.send = (b, at) =>
        new Promise((ok, no) => {
          answer = () => (landed & 1 ? ok(send(b, at)) : no(new Error('offline')))
        })
      const saving = d.save(schema, body('One two'))
      await Promise.resolve()
      const once = d.last(schema, body('One two three'))!
      const twice = d.last(schema, body('One two three four'))!
      answer()
      await saving
      s.wire.send = send
      if (landed & 2) await send(once.body, once.at)
      if (landed & 4) await send(twice.body, twice.at)
      if (door === 'patch') await d.save(schema, body('One two three four five'))
      else writeInto(s.room, d.onto(docOf(schema, body('One two three four five')), stateOf(s.room, schema)!).doc)
      assert.deepEqual(s.says(), ['One two three four five'], `${landed} ${door}`)
    }
  }
  for (const arrived of [true, false]) {
    const s = server(body('One'))
    const d = new Draft(s.wire)
    const read = await s.wire.read()
    d.heard(read)
    d.begin(read.body)
    s.fail = 'after'
    await assert.rejects(d.save(schema, body('One two')))
    s.fail = null
    const out = d.last(schema, body('One two three'))!
    if (arrived) await s.wire.send(out.body, out.at)
    await d.save(schema, body('One two three'))
    assert.deepEqual(s.says(), ['One two three'], `${arrived}`)
  }
})

test('a save still being made ready when the page closed did not keep the words, and does not say so', async () => {
  const s = server(body('One'))
  const d = new Draft(s.wire).opened(body('One'))
  d.begin(body('One'))
  const saving = d.save(schema, body('One two'))
  assert.ok(d.last(schema, body('One two')))
  await saving
  assert.equal(s.sends, 0)
  assert.equal(d.has(body('One two')), false)
  await d.save(schema, body('One two'))
  assert.deepEqual(s.says(), ['One two'])
})

test('a line under a block somebody else is changing lands under it, and typing in the block stays in it', async () => {
  const code = (text: string) => ({ type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text }] })
  const list = (...items: string[]) => ({ type: 'orderedList', content: items.map((t) => ({ type: 'listItem', content: [p(t)] })) })
  for (const [was, theirs, mine] of [
    [code('x = 1'), code('x = 1, theirs'), code('x WORD = 1')],
    [list('one', 'two'), list('one', 'two, theirs'), list('one WORD', 'two')],
    [p('A line'), p('A line, theirs'), p('A WORD line')],
  ] as [unknown, unknown, unknown][]) {
    const s = server({ type: 'doc', content: [p('Top'), was, p('End')] })
    const d = new Draft(s.wire)
    const read = await s.wire.read()
    d.heard(read)
    d.begin(docOf(schema, read.body).toJSON())
    s.writes(() => docOf(schema, { type: 'doc', content: [p('Top'), theirs, p('End')] }), false)
    await d.save(schema, docOf(schema, { type: 'doc', content: [p('Top'), was, p('MINE'), p('End')] }).toJSON())
    const whole = docOf(schema, theirs === undefined ? {} : { type: 'doc', content: [theirs] }).textContent
    assert.deepEqual(s.says(), ['Top', whole, 'MINE', 'End'])
    await d.save(schema, docOf(schema, { type: 'doc', content: [p('Top'), mine, p('MINE'), p('End')] }).toJSON())
    const said = s.says()
    assert.equal(said.length, 4, said.join(' | '))
    assert.match(said[1]!, /WORD/)
    assert.match(said[1]!, /theirs/)
    assert.deepEqual([said[0], said[2], said[3]], ['Top', 'MINE', 'End'])
  }
})

test('typed on a document read again after a save, others’ words in it are not put in twice', async () => {
  const s = server(body('One', 'Two'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  d.begin(first.body)
  await d.save(schema, body('One and mine', 'Two'))
  s.writes((n) => edit(n, 1, 'Two and theirs'))
  /* A comment posted reads the document again, and the page draws it. */
  const again = await s.wire.read()
  assert.equal(d.heard(again), true)
  d.begin(again.body)
  const mine = docOf(schema, body('One and mine', 'Two and theirs, right'))
  assert.deepEqual(lines(d.onto(mine, stateOf(s.room, schema)!).doc.toJSON()), ['One and mine', 'Two and theirs, right'])
})

test('a read from before a save is said to be old, so its body is not drawn', async () => {
  const s = server(body('One'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  assert.equal(d.heard(first), true)
  d.begin(first.body)
  await d.save(schema, body('One', 'Saved words'))
  assert.equal(d.heard(first), false)
  assert.deepEqual(lines(d.says), ['One', 'Saved words'])
})

test('a document put back to an earlier version gets nothing more from the typing before it', async () => {
  const s = server(body('One'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.begin(first.body)
  const saving = d.save(schema, body('One, typed'))
  d.stop()
  assert.deepEqual(await saving, { version: null })
  assert.equal(s.sends, 0)
})

test('blocks nobody touched go back as the server had them, whatever this editor fills in', async () => {
  /* As Markdown leaves a list: without the number it starts from. */
  const list = (...items: string[]) => ({ type: 'orderedList', content: items.map((t) => ({ type: 'listItem', content: [p(t)] })) })
  const stored = { type: 'doc', content: [list('First', 'Second'), p('Mine')] }
  const s = server(stored)
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  /* The editor's own copy says `start`. */
  const held = docOf(schema, first.body).toJSON()
  d.begin(held)
  const typed = docOf(schema, { ...held, content: [held.content[0], p('Mine and more')] }).toJSON()
  /* Somebody is writing in the list right beside it. */
  mergeInto(s.room, bodyOf(s.room), { type: 'doc', content: [list('First', 'Second, theirs'), p('Mine')] })
  const out = d.last(schema, typed)!
  assert.deepEqual((out.body as { content: unknown[] }).content[0], (first.body as { content: unknown[] }).content[0])
  assert.equal((await s.wire.send(out.body, out.at)).conflicts, 0)
  assert.deepEqual(s.says(), ['FirstSecond, theirs', 'Mine and more'])
})

test('a large body says its revision, and one no longer kept is read again and written on', async () => {
  const s = server(body('One', 'Two'), 2)
  s.large = true
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  d.begin(first.body)
  for (let i = 0; i < 4; i++) {
    const now = await s.wire.read()
    await s.wire.send(insert(docOf(schema, now.body), 2, `Theirs ${i}`).toJSON(), now)
  }
  await d.save(schema, body('One, mine', 'Two'))
  assert.deepEqual(s.says(), ['One, mine', 'Two', 'Theirs 3', 'Theirs 2', 'Theirs 1', 'Theirs 0'])
})

test('a save whose answer was lost is not written twice, and one that never arrived is written once', async () => {
  for (const fail of ['before', 'after'] as const) {
    const s = server(body('One'))
    const d = new Draft(s.wire)
    const first = await s.wire.read()
    d.heard(first)
    d.begin(first.body)
    s.fail = fail
    await assert.rejects(d.save(schema, body('One two')))
    assert.equal(d.has(body('One two')), false)
    s.writes((n) => insert(n, 0, 'Theirs'))
    s.fail = null
    await d.save(schema, body('One two three'))
    assert.deepEqual(s.says(), ['Theirs', 'One two three'], fail)
  }
})

test('the last thing a closing page sends takes nothing of anybody else’s', async () => {
  const s = server(body('One', 'Two'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  d.begin(first.body)
  s.writes((n) => insert(n, 2, 'Theirs'))
  await d.save(schema, body('One, mine', 'Two'))
  s.writes((n) => insert(n, 0, 'Theirs again'))
  const out = d.last(schema, body('One, mine, and more', 'Two'))!
  await s.wire.send(out.body, out.at)
  assert.deepEqual(s.says(), ['Theirs again', 'One, mine, and more', 'Two', 'Theirs'])
})

test('a page closed with a save on its way sends what was typed since, and the save it follows', async () => {
  const s = server(body('One', 'Two'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  d.begin(first.body)
  const { send } = s.wire
  let land = () => {}
  s.wire.send = (b, at) => new Promise((ok) => (land = () => ok(send(b, at))))
  void d.save(schema, body('One, mine', 'Two'))
  await Promise.resolve()
  assert.equal(d.last(schema, body('One, mine', 'Two')), null)
  const out = d.last(schema, body('One, mine, and more', 'Two', 'And this'))!
  land()
  await send(out.body, out.at)
  assert.deepEqual(s.says(), ['One, mine, and more', 'Two', 'And this'])
})

test('a read asked for before a save and answered after it is not what the next save is written on', async () => {
  const s = server(body('One', 'Two'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  d.begin(first.body)
  const { read } = s.wire
  /* The read after the save never answers, and the old one does. */
  s.wire.read = () => Promise.reject(new Error('offline'))
  await d.save(schema, body('One', 'A new line', 'Two'))
  s.wire.read = read
  d.heard(first)
  await d.save(schema, body('One', 'A new line, and more', 'Two'))
  assert.deepEqual(s.says(), ['One', 'A new line, and more', 'Two'])
})

test('nothing is put on the save a page has already given to the room', async () => {
  const s = server(body('One'))
  const d = new Draft(s.wire)
  const first = await s.wire.read()
  d.heard(first)
  d.begin(first.body)
  s.fail = 'before'
  const saving = d.save(schema, body('One two'))
  const room = stateOf(s.room, schema)!
  const words = docOf(schema, body('One two three'))
  const next = d.onto(words, room)
  writeInto(s.room, next.doc)
  d.given(words.toJSON(), next.doc.toJSON())
  assert.deepEqual(await saving, { version: null })
  assert.deepEqual(s.says(), ['One two three'])
  assert.equal(d.has(words.toJSON()), true)
})

test('the room that answers in the end is waited for until it says what was sent', async () => {
  const s = server(body('One'))
  const d = new Draft(s.wire, 40)
  const first = await s.wire.read()
  const early = stateOf(s.room, schema)!
  d.heard(first)
  d.begin(first.body)
  await d.save(schema, body('One two'))
  const mine = docOf(schema, body('One two three'))
  /* The room as it was: not yet. Once it says the words, or the version, they are not put in again. */
  assert.equal(d.waits(schema, early, null), true)
  assert.equal(d.waits(schema, stateOf(s.room, schema)!, null), false)
  assert.deepEqual(lines(d.onto(mine, stateOf(s.room, schema)!).doc.toJSON()), ['One two three'])
  s.writes((n) => edit(n, 0, 'One two (theirs)'))
  assert.equal(d.waits(schema, stateOf(s.room, schema)!, s.version()), false)
  const said = lines(d.onto(mine, stateOf(s.room, schema)!).doc.toJSON())[0]!
  assert.equal(said.split('two').length, 2, said)
  assert.match(said, /theirs/)
  assert.match(said, /three/)
  /* Past the wait, what was certainly kept is not put in twice. */
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(d.waits(schema, early, null), false)
  assert.equal(lines(d.onto(mine, stateOf(s.room, schema)!).doc.toJSON())[0]!.split('two').length, 2)
})

/* Two people at random: every word either wrote is there, once when they
   were in different paragraphs, and nothing either left alone is gone. */
let seed = 0
const rnd = (n: number) => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff
  return (seed >> 8) % n
}
let made = 0
const word = (who: string) => `${who}${++made}`
/** One change by one person, to a line of theirs or a new one; `own` says which lines are theirs. */
function change(d: Node, who: string, wrote: Set<string>, cut: Set<string>): Node {
  const said = lines(d.toJSON())
  const own = said.map((t, i) => ({ t, i })).filter((l) => l.t.startsWith(`${who}:`))
  const what = rnd(10)
  const w = word(who)
  if (what < 4 || own.length === 0) {
    wrote.add(w)
    return insert(d, rnd(said.length + 1), `${who}: ${w}`)
  }
  const l = own[rnd(own.length)]!
  if (what < 8) {
    const words = l.t.split(' ')
    words.splice(1 + rnd(words.length), 0, w)
    wrote.add(w)
    return edit(d, l.i, words.join(' '))
  }
  for (const gone of l.t.split(' ').slice(1)) cut.add(gone)
  return docOf(schema, { type: 'doc', content: said.filter((_, i) => i !== l.i).map(p) })
}

test('two people at once, one in the room and one saving: nothing lost and nothing twice', async () => {
  for (let run = 0; run < 400; run++) {
    seed = run + 1
    made = 0
    const first = body('keep0', 'A: a', 'keep1', 'B: b', 'keep2', 'A: aa', 'keep3', 'B: bb', 'keep4')
    const s = server(first, 3)
    const d = new Draft(s.wire, 0)
    const [wrote, cut] = [new Set<string>(), new Set<string>()]
    const start = await s.wire.read()
    /* Half the time on a copy kept from before the other one's last edits. */
    if (rnd(2)) d.heard(start)
    d.begin(start.body)
    let mine = docOf(schema, start.body)
    for (let step = 0; step < 8; step++) {
      for (let i = rnd(3); i > 0; i--) s.writes((n) => change(n, 'B', wrote, cut), rnd(2) === 0)
      for (let i = rnd(3); i > 0; i--) mine = change(mine, 'A', wrote, cut)
      if (rnd(3) === 0) {
        s.fail = rnd(6) === 0 ? 'before' : rnd(5) === 0 ? 'after' : null
        await d.save(schema, mine.toJSON()).catch(() => {})
        s.fail = null
        /* Kept, and the document read again: the page draws what it says, and the typing goes on from there. */
        if (d.has(mine.toJSON()) && rnd(2)) {
          if (rnd(2)) d.heard(await s.wire.read())
          mine = docOf(schema, d.says)
          d.begin(mine.toJSON())
        }
      }
    }
    if (rnd(2)) await d.save(schema, mine.toJSON())
    else writeInto(s.room, d.onto(mine, stateOf(s.room, schema)!).doc)
    const said = s.says().join(' ').split(' ')
    const count = (w: string) => said.filter((x) => x === w).length
    for (let i = 0; i < 5; i++) assert.equal(count(`keep${i}`), 1, `run ${run}: keep${i} in ${s.says().join(' | ')}`)
    for (const w of wrote) assert.equal(count(w), cut.has(w) ? 0 : 1, `run ${run}: ${w} in ${s.says().join(' | ')}`)
  }
})

test('two people in the same paragraphs: no word of either is lost', async () => {
  for (let run = 0; run < 300; run++) {
    seed = 5000 + run
    made = 0
    const wrote = new Set<string>()
    const add = (d: Node, who: string) => {
      const i = rnd(d.childCount)
      const words = d.child(i).textContent.split(' ')
      const w = word(who)
      wrote.add(w)
      words.splice(rnd(words.length + 1), 0, w)
      return rnd(4) ? edit(d, i, words.join(' ')) : insert(d, i, w)
    }
    const base = docOf(schema, body('one two three', '', 'four five six', 'seven'))
    let [mine, theirs] = [base, base]
    for (let i = 1 + rnd(3); i > 0; i--) mine = add(mine, 'a')
    for (let i = 1 + rnd(3); i > 0; i--) theirs = add(theirs, 'b')
    assert.ok(sameWords(rebased(base, mine, base).doc, mine), `run ${run}: alone, it is what was typed`)
    assert.ok(sameWords(rebased(base, base, theirs).doc, theirs), `run ${run}: with nothing typed, it is theirs`)
    const { doc, place } = rebased(base, mine, theirs)
    const said = lines(doc.toJSON()).join(' ')
    for (const w of wrote) assert.match(said, new RegExp(w), `run ${run}`)
    for (let at = 0; at <= mine.content.size; at++) {
      const to = place(at)
      assert.ok(to >= 0 && to <= doc.content.size, `run ${run}: a caret at ${at} goes to ${to}`)
    }
  }
})
