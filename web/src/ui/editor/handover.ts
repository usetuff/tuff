import type { Node, Schema } from '@tiptap/pm/model'
import { ReplaceStep, Transform } from '@tiptap/pm/transform'
import { BLOCK_ID } from '@tracker/shared-schema'
import type * as Y from 'yjs'
import { updateYFragment, yXmlFragmentToProsemirrorJSON } from 'y-prosemirror'
import { FRAGMENT } from '../../data/coedit.js'
import { fits } from '../../data/coeditCheck.js'

/*
 * What somebody typed before the document's room answered, put into the
 * shared state the moment it has.
 * Apart from the screen so the tests can ask it without one.
 */

type Json = Record<string, unknown>

/** A stored body as this editor holds it; a new document's `{}` is its one empty line. */
export function docOf(schema: Schema, body: unknown): Node {
  const content = (body as { content?: unknown[] } | null)?.content
  if (!Array.isArray(content) || content.length === 0) return schema.topNodeType.createAndFill()!
  return schema.nodeFromJSON(body as Json)
}

/*
 * Without the blocks' anchors: the server names a block the first time the
 * room is opened and the editor names the ones it writes, so two copies of
 * one document may differ in nothing else. Taking them out moves nothing —
 * an attribute has no length — so a place in one is a place in the other.
 */
function plain(doc: Node): Node {
  const walk = (n: Json): Json => {
    const attrs = n.attrs as Json | undefined
    const kids = n.content as Json[] | undefined
    return { ...n, ...(attrs ? { attrs: { ...attrs, [BLOCK_ID]: null } } : {}), ...(kids ? { content: kids.map(walk) } : {}) }
  }
  return doc.type.schema.nodeFromJSON(walk(doc.toJSON() as Json))
}

/** Whether two copies say the same, anchors aside. */
export const sameWords = (a: Node, b: Node): boolean => plain(a).eq(plain(b))

/** The one stretch two documents differ in: `from`–`to` in the first, `from`–`end` in the second. */
function stretch(a: Node, b: Node): { from: number; to: number; end: number } | null {
  const from = a.content.findDiffStart(b.content)
  if (from === null) return null
  const last = a.content.findDiffEnd(b.content)!
  /* A letter typed beside its twin matches from both ends. */
  const over = Math.max(0, from - Math.min(last.a, last.b))
  return { from, to: last.a + over, end: last.b + over }
}

/**
 * `mine`, written from `base`, on the document as it is `now`: what changed
 * here goes where it was written, moved by what others changed meanwhile.
 * Where both changed one stretch theirs stays and mine goes in after it, so
 * neither loses a word. `place` says where a caret in `mine` is in the
 * result.
 */
export function rebased(base: Node, mine: Node, now: Node): { doc: Node; place: (at: number) => number } {
  const [b, m, n] = [plain(base), plain(mine), plain(now)]
  const here = stretch(b, m)
  if (!here || m.eq(n)) return { doc: now, place: (at) => at }
  const there = stretch(b, n)
  const moved = there ? new ReplaceStep(there.from, there.to, n.slice(there.from, there.end)).getMap() : null
  const at = (p: number, side: number) => (moved ? moved.map(p, side) : p)
  const both = there !== null && here.from < there.to && there.from < here.to
  const to = at(here.to, 1)
  const from = both ? to : at(here.from, 1)
  const words = mine.slice(here.from, here.end)
  const tr = new Transform(now)
  /* As it was cut when it still fits so; fitted where it does not. */
  if (both || tr.maybeStep(new ReplaceStep(from, to, words)).failed) tr.replace(from, to, words)
  const grown = here.end - here.to
  return {
    doc: tr.doc,
    place: (p) => {
      if (p < here.from) return tr.mapping.map(at(p, -1), -1)
      if (p <= here.end) return Math.min(from + (p - here.from), tr.doc.content.size)
      return tr.mapping.map(at(p - grown, 1), 1)
    },
  }
}

/** The shared state as this editor would hold it; null when it holds something the editor does not know. */
export function stateOf(doc: Y.Doc, schema: Schema): Node | null {
  const fragment = doc.getXmlFragment(FRAGMENT)
  if (!fits(fragment, schema)) return null
  try {
    const now = docOf(schema, yXmlFragmentToProsemirrorJSON(fragment))
    now.check()
    return now
  } catch {
    return null
  }
}

/** Written into the shared state as one edit of this page's; only what differs is touched. */
export function writeInto(doc: Y.Doc, words: Node): void {
  updateYFragment(doc, doc.getXmlFragment(FRAGMENT), words, { mapping: new Map(), isOMark: new Map() })
}
