import { ANCHORED, BLOCK_ID } from '@tracker/shared-schema'
import * as Y from 'yjs'
import { bodyOf, key, mergeInto, stateFrom } from './yjson.js'

/** What a body sent with the one it was written on comes to. */
export type MergedBody = {
  /** The body to store: what is stored already when nothing of the caller's went in. */
  body: unknown
  changed: boolean
  /** Places left as they are, because somebody else changed them too. */
  conflicts: number
}

type Node = { type?: unknown; attrs?: Record<string, unknown>; content?: unknown }

/* The merge names every block it puts in, for links to a document's
   paragraphs. A description has none. */
function unnamed(n: unknown): unknown {
  if (!n || typeof n !== 'object') return n
  const { attrs, content, ...rest } = n as Node
  const named = attrs && BLOCK_ID in attrs && ANCHORED.includes(String(rest.type))
  const { [BLOCK_ID]: _name, ...others } = attrs ?? {}
  const kept = named ? others : attrs
  return {
    ...rest,
    ...(kept && Object.keys(kept).length > 0 ? { attrs: kept } : {}),
    ...(Array.isArray(content) ? { content: content.map(unnamed) } : content === undefined ? {} : { content }),
  }
}

/** No description and one with nothing in it are the same to compare. */
const said = (body: unknown) => key(body ?? { type: 'doc', content: [] })

/**
 * A description written whole, on a body that may no longer be the one
 * stored — `docs/specs/task-screen.md`, "Two people in one description".
 *
 * What the caller changed is the difference between `base`, the body they
 * began from, and `sent`; that difference and nothing else goes into what is
 * stored now, by the rules a document's `base_body` goes by (`mergeInto`).
 * The shared state is only the merge's working copy here: a task keeps none.
 */
export function mergedBody(stored: unknown, base: unknown, sent: unknown): MergedBody {
  if (said(sent) === said(stored)) return { body: stored, changed: false, conflicts: 0 }
  if (said(base) === said(stored)) return { body: sent, changed: true, conflicts: 0 }
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, stateFrom(stored))
    const { changed, conflicts } = mergeInto(doc, base, sent)
    return { body: changed ? unnamed(bodyOf(doc)) : stored, changed, conflicts }
  } finally {
    doc.destroy()
  }
}
