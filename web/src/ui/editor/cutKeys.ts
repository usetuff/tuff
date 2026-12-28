import type { Editor as Tip } from '@tiptap/react'
import { secretsIn } from '@tracker/shared-schema'

/**
 * The keys taken out of an editor's words, and nothing else: what is round
 * them stays, and so does the caret.
 * A link that went to an address with the key in it keeps its
 * words and stops being a link.
 *
 * One change, so one ⌘Z brings it back, and marked `settle`: a body that
 * saves as it is written saves this at once rather than on leaving it.
 */
export function cutKeysFrom(e: Tip, but: ReadonlySet<string> = new Set()): void {
  let text = ''
  /* Where each run of words starts, in the text read and in the document. */
  const runs: { at: number; pos: number }[] = []
  e.state.doc.descendants((node, pos) => {
    if (node.isText) {
      runs.push({ at: text.length, pos })
      text += node.text ?? ''
    } else if (node.isTextblock) {
      if (text) text += '\n'
    } else if (node.isInline) text += node.type.name === 'hardBreak' ? '\n' : '\uFFFC'
  })
  const posOf = (at: number) => {
    let r = runs[0]!
    for (const x of runs) {
      if (x.at > at) break
      r = x
    }
    return r.pos + at - r.at
  }
  const isNew = (value: string) => secretsIn(value).some((s) => !but.has(value.slice(s.at, s.at + s.length)))
  const tr = e.state.tr
  for (const s of secretsIn(text).reverse()) {
    if (but.has(text.slice(s.at, s.at + s.length))) continue
    let end = s.at + s.length
    if (text[end] === ' ' && (s.at === 0 || /\s/.test(text[s.at - 1]!))) end += 1
    tr.delete(posOf(s.at), posOf(end - 1) + 1)
  }
  tr.doc.descendants((node, pos) => {
    for (const m of node.marks) if (typeof m.attrs.href === 'string' && isNew(m.attrs.href)) tr.removeMark(pos, pos + node.nodeSize, m)
  })
  if (tr.docChanged) e.view.dispatch(tr.setMeta('settle', true).scrollIntoView())
  e.view.focus()
}
