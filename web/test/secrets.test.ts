import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Schema, type Node } from '@tiptap/pm/model'
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state'
import type { Editor } from '@tiptap/react'
import { cutKeys, keysInBody, keysInText } from '../src/data/secrets.js'
import { cutKeysFrom } from '../src/ui/editor/cutKeys.js'

/* Remove it, in a line and in a small document. */

const KEY = `ghp_${'aB3d'.repeat(9)}`
const OTHER = `sk_live_${'9xYz'.repeat(6)}`

test('a key is cut out of a line with one of its two spaces, and the caret stays by its words', () => {
  const line = `use ${KEY} for now`
  assert.deepEqual(cutKeys(line), { text: 'use for now', caret: 11 })
  // After it, in it, before it.
  assert.equal(cutKeys(line, line.length - 3).caret, 8)
  assert.equal(cutKeys(line, 12).caret, 4)
  assert.equal(cutKeys(line, 2).caret, 2)
  assert.deepEqual(cutKeys(`${KEY} first`, 0), { text: 'first', caret: 0 })
  assert.deepEqual(cutKeys(`(${KEY})`), { text: '()', caret: 2 })
  assert.equal(cutKeys('sk-ating is no key').text, 'sk-ating is no key')
})

test('every key goes but the ones let through', () => {
  const line = `${KEY} and ${OTHER}`
  assert.deepEqual(keysInText(line), [KEY, OTHER])
  assert.equal(cutKeys(line).text, 'and ')
  assert.equal(cutKeys(line, 0, new Set([KEY])).text, `${KEY} and `)
})

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*' },
    text: { group: 'inline' },
    mention: { group: 'inline', inline: true, attrs: { id: { default: 'a1' } } },
    hardBreak: { group: 'inline', inline: true },
  },
  marks: { bold: {}, link: { attrs: { href: {} } } },
})
const p = (...inside: (string | Node)[]) =>
  schema.node(
    'paragraph',
    null,
    inside.map((x) => (typeof x === 'string' ? schema.text(x) : x)),
  )

/** As much of the editor as the cut asks for, and what became of the document. */
function cut(doc: Node, caret: number, but?: ReadonlySet<string>) {
  let state = EditorState.create({ doc })
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, caret)))
  const seen: Transaction[] = []
  const e = { state, view: { dispatch: (tr: Transaction) => seen.push(tr), focus: () => {} } } as unknown as Editor
  cutKeysFrom(e, but)
  assert.ok(seen.length <= 1, 'one change, so one undo')
  if (seen[0]) state = state.apply(seen[0])
  return { doc: state.doc, caret: state.selection.from }
}

test('in a document: a key half bold, one after a mention, and one over several lines', () => {
  const bold = schema.mark('bold')
  const half = p('a ', schema.text(KEY.slice(0, 9), [bold]), KEY.slice(9), ' b')
  const doc = schema.node('doc', null, [half, p(schema.node('mention'), ` ${OTHER}`), p('last')])
  assert.deepEqual(keysInBody(doc.toJSON()), [KEY, OTHER])
  const out = cut(doc, doc.content.size - 1)
  assert.deepEqual(
    out.doc.content.content.map((n) => n.textContent),
    ['a b', ' ', 'last'],
  )
  assert.equal(out.caret, out.doc.content.size - 1, 'the caret is still at the end of the last line')
  assert.equal(out.doc.child(1).child(0).type.name, 'mention')

  /* Put together here, so no line of this file is a key to a scanner. */
  const edge = (word: string) => ['-----', word, ' RSA PRIVATE', ' KEY-----'].join('')
  const pem = [edge('BEGIN'), 'MIIEowIBAAKCAQEA'.repeat(4), 'Zm9vYmFy'.repeat(8), edge('END')]
  const lines = schema.node('doc', null, [p('key:'), ...pem.map((x) => p(x)), p('done')])
  assert.equal(keysInBody(lines.toJSON()).length, 1)
  assert.deepEqual(
    cut(lines, 1).doc.content.content.map((n) => n.textContent),
    ['key:', '', 'done'],
  )
})

test('a link to an address with a key in it keeps its words and is no link, and one let through stays', () => {
  const link = schema.mark('link', { href: `https://x.example/?token=${KEY}` })
  const doc = schema.node('doc', null, [p('see ', schema.text('the page', [link]), '.')])
  assert.deepEqual(keysInBody(doc.toJSON()), [KEY])
  const out = cut(doc, 1).doc
  assert.equal(out.textContent, 'see the page.')
  assert.deepEqual(keysInBody(out.toJSON()), [])
  assert.deepEqual(keysInBody(cut(doc, 1, new Set([KEY])).doc.toJSON()), [KEY])
})
