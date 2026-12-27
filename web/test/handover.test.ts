import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as Y from 'yjs'
import { type Node, Schema } from '@tiptap/pm/model'
import { yXmlFragmentToProsemirrorJSON } from 'y-prosemirror'
import { docOf, rebased, sameWords, stateOf, writeInto } from '../src/ui/editor/handover.js'

/*
 * Words typed before a document's room answered, and what the room held by
 * then: both are kept.
 */

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*', attrs: { blockId: { default: null } } },
    heading: { group: 'block', content: 'text*', attrs: { blockId: { default: null }, level: { default: 1 } } },
    bulletList: { group: 'block', content: 'listItem+' },
    listItem: { content: 'paragraph+' },
    text: {},
  },
  marks: { bold: {} },
})
const p = (text: string, id?: string) => ({
  type: 'paragraph',
  ...(id ? { attrs: { blockId: id } } : {}),
  ...(text ? { content: [{ type: 'text', text }] } : {}),
})
const doc = (...blocks: unknown[]) => docOf(schema, { type: 'doc', content: blocks })
const lines = (d: Node) => {
  const out: string[] = []
  d.forEach((n) => out.push(n.textContent))
  return out
}
/** The letter before a place, which says where a caret there stands. */
const before = (d: Node, at: number) => d.textBetween(Math.max(0, at - 1), at)

test('a document nobody else touched is what was typed, and the caret stays', () => {
  const mine = doc(p('Quick words'))
  const r = rebased(docOf(schema, {}), mine, docOf(schema, {}))
  assert.deepEqual(lines(r.doc), ['Quick words'])
  assert.equal(r.place(12), 12)
})

test('a line added above by somebody else moves the words and the caret with them', () => {
  const r = rebased(doc(p('One'), p('Two')), doc(p('One'), p('Two and mine')), doc(p('New'), p('One'), p('Two')))
  assert.deepEqual(lines(r.doc), ['New', 'One', 'Two and mine'])
  const caret = r.place(5 + 1 + 'Two and mine'.length)
  assert.equal(r.doc.resolve(caret).parent.textContent, 'Two and mine')
  assert.equal(before(r.doc, caret), 'e')
})

test('two edits in one line, apart, are both there', () => {
  const r = rebased(doc(p('abcdef')), doc(p('abcdefMINE')), doc(p('aTHEIRSbcdef')))
  assert.deepEqual(lines(r.doc), ['aTHEIRSbcdefMINE'])
})

test('one stretch changed by both keeps theirs and mine', () => {
  const r = rebased(doc(p('the old words')), doc(p('the mine words')), doc(p('the theirs words')))
  const said = lines(r.doc).join(' ')
  assert.match(said, /theirs/)
  assert.match(said, /mine/)
})

test('both starting an empty document lose nothing', () => {
  const r = rebased(docOf(schema, {}), doc(p('Mine')), doc(p('Theirs')))
  const said = lines(r.doc).join(' ')
  assert.match(said, /Theirs/)
  assert.match(said, /Mine/)
})

test('words the room already has are not written twice', () => {
  const r = rebased(doc(p('One')), doc(p('One two')), doc(p('One two')))
  assert.deepEqual(lines(r.doc), ['One two'])
})

test('a letter typed beside its twin, a line made and a line taken out', () => {
  assert.deepEqual(lines(rebased(doc(p('aab')), doc(p('aaab')), doc(p('aab'))).doc), ['aaab'])
  assert.deepEqual(lines(rebased(doc(p('ab')), doc(p('a'), p('b')), doc(p('ab'))).doc), ['a', 'b'])
  assert.deepEqual(lines(rebased(doc(p('a'), p('b'), p('c')), doc(p('a'), p('c')), doc(p('a'), p('b'), p('c'))).doc), ['a', 'c'])
})

test('Enter inside a line somebody else is typing on, and two lines joined: every word once, where it was', () => {
  const base = doc(p('alpha beta gamma'), p('Last'))
  const cut = rebased(base, doc(p('alpha beta '), p('gamma'), p('Last')), doc(p('alpha beta gamma delta'), p('Last')))
  assert.deepEqual(lines(cut.doc), ['alpha beta ', 'gamma delta', 'Last'])
  const typed = rebased(base, doc(p('alpha beta '), p('mine gamma'), p('Last')), doc(p('alpha beta gamma delta'), p('Last')))
  assert.deepEqual(lines(typed.doc), ['alpha beta ', 'mine gamma delta', 'Last'])
  const two = doc(p('alpha beta '), p('gamma'), p('Last'))
  const joined = rebased(two, doc(p('alpha beta gamma'), p('Last')), doc(p('alpha beta '), p('gamma delta'), p('Last')))
  assert.deepEqual(lines(joined.doc), ['alpha beta gamma delta', 'Last'])
})

test('an item of a list cut in two while somebody types at its end', () => {
  const item = (t: string) => ({ type: 'listItem', content: [p(t)] })
  const list = (...items: string[]) => doc({ type: 'bulletList', content: items.map(item) })
  const r = rebased(list('alpha beta gamma', 'last'), list('alpha beta ', 'gamma', 'last'), list('alpha beta gamma delta', 'last'))
  const said: string[] = []
  r.doc.descendants((n) => void (n.type.name === 'paragraph' && said.push(n.textContent)))
  assert.deepEqual(said, ['alpha beta ', 'gamma delta', 'last'])
})

test('the anchors the room gave its blocks stay', () => {
  const now = doc(p('One', 'room1'), p('Two', 'room2'))
  const r = rebased(doc(p('One'), p('Two')), doc(p('One', 'here1'), p('Two and mine', 'here2')), now)
  assert.deepEqual(lines(r.doc), ['One', 'Two and mine'])
  assert.deepEqual([r.doc.child(0).attrs.blockId, r.doc.child(1).attrs.blockId], ['room1', 'room2'])
})

test('written into the shared state, only what differs is sent', () => {
  const y = new Y.Doc()
  writeInto(y, doc(p('One', 'a'), p('Two', 'b')))
  const before = Y.encodeStateVector(y)
  const now = stateOf(y, schema)!
  assert.ok(sameWords(now, doc(p('One'), p('Two'))))
  writeInto(y, rebased(doc(p('One'), p('Two')), doc(p('One'), p('Two!')), now).doc)
  const { structs, ds } = Y.decodeUpdate(Y.encodeStateAsUpdate(y, before))
  assert.equal(
    structs.reduce((n, s) => n + s.length, 0),
    1,
    'the one letter',
  )
  assert.equal([...ds.clients.values()].flat().length, 0, 'and nothing taken out')
  assert.deepEqual(lines(docOf(schema, yXmlFragmentToProsemirrorJSON(y.getXmlFragment('default')))), ['One', 'Two!'])
})

test('a state with a block this editor does not know is not written into', () => {
  const y = new Y.Doc()
  y.getXmlFragment('default').insert(0, [new Y.XmlElement('callout')])
  assert.equal(stateOf(y, schema), null)
})
