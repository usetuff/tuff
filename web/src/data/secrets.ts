import { useRef, useState } from 'react'
import { bodyWords, secretsIn } from '@tracker/shared-schema'
import { keepHere } from './device.js'

/**
 * Keys in what somebody is writing. The
 * formats are the server's own list; here is what a field asks of them.
 */

/** The keys in a line of plain words, as they are written in it. */
export const keysInText = (text: string): string[] => secretsIn(text).map((s) => text.slice(s.at, s.at + s.length))

/** The addresses a body's links go to, which are not among its words. */
function addresses(node: unknown, out: string[] = []): string[] {
  const n = node as { marks?: { attrs?: { href?: unknown } }[]; content?: unknown[] } | null
  if (!n || typeof n !== 'object') return out
  if (Array.isArray(n.marks)) for (const m of n.marks) if (typeof m?.attrs?.href === 'string') out.push(m.attrs.href)
  if (Array.isArray(n.content)) for (const c of n.content) addresses(c, out)
  return out
}

/** The keys in a body: in its words, and in where its links go. */
export function keysInBody(body: unknown): string[] {
  if (!body) return []
  return [...new Set([...keysInText(bodyWords(body).text), ...addresses(body).flatMap(keysInText)])]
}

/**
 * A line with its keys cut out, but for the ones already allowed, and where
 * the caret goes: where it was, or where the key it stood in was. The two
 * spaces a key leaves in the middle of a sentence are one.
 */
export function cutKeys(text: string, caret = text.length, but: ReadonlySet<string> = new Set()): { text: string; caret: number } {
  let out = ''
  let from = 0
  let at = caret
  for (const s of secretsIn(text)) {
    if (but.has(text.slice(s.at, s.at + s.length))) continue
    let end = s.at + s.length
    if (text[end] === ' ' && (s.at === 0 || text[s.at - 1] === ' ')) end += 1
    if (caret >= end) at -= end - s.at
    else if (caret > s.at) at -= caret - s.at
    out += text.slice(from, s.at)
    from = end
  }
  return { text: out + text.slice(from), caret: at }
}

/**
 * The question asked once of a text before it goes: whether a key in it was
 * meant. `held` is what is there already — the message being changed — and
 * is not asked about. A key let through is not asked about again while the
 * text is the same one; another key is.
 */
export function useKeyAsk(held: () => readonly string[] = () => []) {
  const allowed = useRef<Set<string> | null>(null)
  if (allowed.current === null) allowed.current = new Set(held())
  const [asking, setAsking] = useState(false)
  const news = (keys: readonly string[]) => keys.some((k) => !allowed.current!.has(k))
  return {
    /** What was let through, for `cutKeys`. */
    allowed: () => allowed.current as ReadonlySet<string>,
    /** Whether these may go; when not, the question is up. */
    may(keys: readonly string[]): boolean {
      const ask = news(keys)
      setAsking(ask)
      return !ask
    },
    /** Whether the line is drawn: asked, and the key still there. */
    up: (keys: () => readonly string[]): boolean => asking && news(keys()),
    /** Send anyway. */
    allow(keys: readonly string[]) {
      for (const k of keys) allowed.current!.add(k)
      setAsking(false)
    },
    /** The key was taken out. */
    down: () => setAsking(false),
    /** Another text: what was let through belongs to the last one. Given
        the keys that text holds already, which are not asked about. */
    fresh(had: readonly string[] = []) {
      allowed.current = new Set(had)
      setAsking(false)
    },
  }
}

/* What was kept on an open description, on this device: the task and a
   number made of the key, never the key. */
const KEPT = 'tracker:keys-kept'
function mark(taskId: string, key: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0
  return `${taskId}:${h.toString(36)}`
}
function kept(): string[] {
  try {
    const had: unknown = JSON.parse(localStorage.getItem(KEPT) ?? '[]')
    return Array.isArray(had) ? had.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
export function keysNotKept(taskId: string, keys: readonly string[]): string[] {
  if (keys.length === 0) return []
  const had = new Set(kept())
  return keys.filter((k) => !had.has(mark(taskId, k)))
}
export function keepKeys(taskId: string, keys: readonly string[]): void {
  try {
    keepHere(KEPT, JSON.stringify([...new Set([...kept(), ...keys.map((k) => mark(taskId, k))])].slice(-200)))
  } catch {
    /* Storage refused: asked again the next time the task is opened. */
  }
}
