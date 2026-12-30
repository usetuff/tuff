import { useEffect, useRef, useState } from 'react'
import { plain } from '../../data/doc.js'

type One = { id: string; author_id: string | null; author_name: string; created_at: string; body: unknown }

/** What came in since `last`, from anybody but `me`, as it is said aloud. */
export function saidSince(messages: readonly One[], last: string, me: string | null): string {
  return messages
    .filter((m) => m.created_at > last && m.author_id !== me)
    .slice(-3)
    .map((m) => [m.author_name, plain(m.body).slice(0, 200)].filter(Boolean).join(': '))
    .join('. ')
}

/**
 * What arrives in the open room, said to a screen reader and drawn for
 * nobody. The list itself is not a live
 * region: a page read back or a room opened would be read out whole.
 */
export function Heard({ room, messages, me, ready }: { room: string | null; messages: readonly One[]; me: string | null; ready: boolean }) {
  const last = useRef<{ room: string | null; at: string } | null>(null)
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (!ready) return
    const newest = messages.reduce((at, m) => (m.created_at > at ? m.created_at : at), '')
    const was = last.current
    if (was?.room !== room) setSaid('')
    else if (newest > was.at) {
      const words = saidSince(messages, was.at, me)
      if (words) setSaid(words)
    }
    last.current = { room, at: was?.room === room && was.at > newest ? was.at : newest }
  }, [messages, room, me, ready])
  return (
    <p data-heard role="log" aria-live="polite" className="sr-only">
      {said}
    </p>
  )
}
