import { format } from '../../data/route.js'
import { CHAT as W } from '../../words/chat.js'
import { saidIn } from './forwarded.jsx'
import { type Message } from './lines.jsx'

/*
 * A message as a quote in the line — `docs/specs/chat-composer.md`,
 * "Quoting a message". Who said it and a link back to it, then its words:
 * a file, a GIF, a link's card and an earlier quote stay behind, and a
 * mention is written out, so the quote calls nobody in.
 */

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: unknown[]; content?: Node[] }

/** The words of a node, with mentions as words and the things that are not words left out. */
function words(n: Node): Node | null {
  if (n.type === 'mention') return { type: 'text', text: `@${String(n.attrs?.label ?? '')}` }
  if (n.type === 'attachment' || n.type === 'gif' || n.type === 'preview' || n.type === 'blockquote') return null
  if (!n.content) return n
  const content = n.content.map(words).filter((c): c is Node => c !== null)
  return { ...n, content }
}

const SAID = new Set(['paragraph', 'bulletList', 'orderedList', 'codeBlock'])

/**
 * What is selected in the message drawn at `el`, as somebody reads it, or
 * nothing when the selection is empty or runs out of its words: a quote is
 * of one message, and what is outside it was not said by its author.
 */
export function selectedIn(el: HTMLElement | null): string {
  const said = el?.querySelector('[data-message-body]')
  const sel = window.getSelection()
  if (!said || !sel || sel.isCollapsed || sel.rangeCount === 0) return ''
  /* Three clicks take a paragraph and end at the start of whatever follows
     it, so it is the words that must all be the message's, not the ends. */
  const inside = sel.getRangeAt(0).cloneRange()
  if (!inside.intersectsNode(said)) return ''
  const all = document.createRange()
  all.selectNodeContents(said)
  if (inside.compareBoundaryPoints(Range.START_TO_START, all) < 0) inside.setStart(all.startContainer, all.startOffset)
  if (inside.compareBoundaryPoints(Range.END_TO_END, all) > 0) inside.setEnd(all.endContainer, all.endOffset)
  const bare = (t: string) => t.replace(/\s+/g, '')
  const text = sel.toString().trim()
  return bare(inside.toString()) === bare(text) ? text : ''
}

/** Words as they were selected: a paragraph a line. */
const lines = (text: string): Node[] =>
  text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] }))

export function quoteOf(m: Message, roomId: string, only = ''): unknown[] {
  const at = format({ view: 'chat', roomId, messageId: m.id, ...(m.parent_id ? { threadId: m.parent_id } : {}) })
  /* With no words of the sender's own, what it forwards is what is quoted,
     under the name of whoever said it. */
  const carried = m.forwarded && saidIn(m) === m.forwarded.body ? m.forwarded : null
  const body = ((saidIn(m) as { content?: Node[] } | null)?.content ?? []).filter((n) => SAID.has(n.type ?? ''))
  const said = only
    ? lines(only)
    : body.map(words).filter((n): n is Node => n !== null && !(n.type === 'paragraph' && !(n.content ?? []).length))
  return [
    {
      type: 'blockquote',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: (carried ? carried.author_name : m.author_name) || W.someone, marks: [{ type: 'bold' }] },
            { type: 'text', text: ' · ' },
            { type: 'text', text: W.viewMessage, marks: [{ type: 'link', attrs: { href: `${location.origin}${at}` } }] },
          ],
        },
        ...said,
      ],
    },
    { type: 'paragraph' },
  ]
}
