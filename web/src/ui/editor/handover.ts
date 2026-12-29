import type { Node, Schema } from '@tiptap/pm/model'
import type * as Y from 'yjs'
import { updateYFragment, yXmlFragmentToProsemirrorJSON } from 'y-prosemirror'
import { FRAGMENT } from '../../data/coedit.js'
import { fits } from '../../data/coeditCheck.js'
import { docOf } from './rebase.js'

/*
 * What somebody typed before the document's room answered, put into the
 * shared state the moment it has.
 * Apart from the screen so the tests can ask it without one. How
 * one body goes onto another is `rebase.ts`.
 */

export { asStored, docOf, rebased, type Rebased, sameWords } from './rebase.js'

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
