import { useCallback, useEffect, useRef, useState } from 'react'
import type { PersonInWorkspace } from '@tracker/shared-schema'
import { api, writingNow } from '../../data/api.js'
import { used } from '../../data/frequent.js'
import { recall, remember } from '../../data/memory.js'
import { keepOpen } from '../../data/socket.js'
import { CHAT as W } from '../../words/chat.js'
import { saidIn } from './forwarded.jsx'
import type { Message } from './lines.jsx'
import { wordsOf } from './messageRow.jsx'
import { useRoomRuns } from './roomRuns.jsx'
import { afterSent } from './thread.jsx'
import { useAgentsWorking, useSayTyping, useTypists } from './typing.jsx'

/**
 * What a thread needs of its room when the room is not on the screen —
 * the list of threads, the my threads spec: who is in it, a beat for
 * every word said there, who is typing and which agents are at work. The
 * room's own screen has all of it from `useRoomHistory`, with the history
 * this has no use for.
 */
export function useThreadRoom(roomId: string) {
  type Members = { members: PersonInWorkspace[]; chosen: boolean }
  const [people, setPeople] = useState<PersonInWorkspace[]>(() => recall<Members>(`room-members:${roomId}`)?.members ?? [])
  const [beat, setBeat] = useState(0)
  const typing = useTypists()
  const say = useRef<((word: string) => void) | null>(null)
  const sayTyping = useSayTyping(say)
  const agents = useAgentsWorking(roomId)
  const runs = useRoomRuns(roomId)
  useEffect(() => {
    let alive = true
    void roomPeople(roomId)
      .then((m) => alive && setPeople(m))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [roomId])
  // biome-ignore lint/correctness/useExhaustiveDependencies: the hooks' handlers only set their state; the room is what opens another socket
  useEffect(() => {
    const again = () => setBeat((b) => b + 1)
    const reopened = () => {
      again()
      void agents.read()
      void runs.read()
    }
    const word = (ev: MessageEvent) => {
      let said: { kind?: string; payload?: { actor_id?: string; author_id?: string; thread?: string | null; run_id?: string } } | null =
        null
      try {
        said = JSON.parse(String(ev.data))
      } catch {
        /* Not a word: the room is read again, as for any other. */
      }
      if (said?.kind === 'typing') {
        if (said.payload?.actor_id) typing.heard(said.payload.actor_id, said.payload.thread ?? null)
        return
      }
      if (said?.kind === 'agent.working') {
        if (said.payload?.run_id) runs.readSoon()
        else void agents.read()
        return
      }
      if (said?.kind === 'message' && said.payload?.author_id) {
        typing.said(said.payload.author_id)
        agents.said(said.payload.author_id)
      }
      again()
    }
    const socket = keepOpen(`/ws/conversations/${roomId}`, word, reopened)
    say.current = socket.send
    return () => {
      say.current = null
      socket.stop()
    }
  }, [roomId])
  return { people, beat, bump: () => setBeat((b) => b + 1), typists: typing.typists, working: agents.working, runs, sayTyping }
}

/** Who is in a room, kept — read ahead of its thread, so the line knows them when it is drawn. */
export function roomPeople(roomId: string): Promise<PersonInWorkspace[]> {
  return api<{ members: PersonInWorkspace[]; chosen: boolean }>(`/conversations/${roomId}/members`).then((r) => {
    remember(`room-members:${roomId}`, { members: r.members ?? [], chosen: r.chosen })
    return r.members ?? []
  })
}

/**
 * What is done to a message outside its room: the same requests a room
 * makes, on the screen first through `turn`, and `after` once the server
 * has answered.
 */
export function useMessageActs(
  meId: string | undefined,
  turn: (id: string, how: (m: Message) => Message | null) => void,
  after: () => void,
) {
  const [made, setMade] = useState<Record<string, string>>({})
  /* One emoji's presses on one message go out in the order they were made
     — `useRoomTools`, `react`. */
  const reacting = useRef(new Map<string, Promise<unknown>>())
  const react = useCallback(
    (m: Message, emoji: string, on: boolean) => {
      if (on) used(emoji)
      const me = meId ?? ''
      turn(m.id, (x) => {
        const others = (x.reactions ?? []).map((r) => (r.emoji === emoji ? { ...r, actors: r.actors.filter((a) => a !== me) } : r))
        const had = others.some((r) => r.emoji === emoji)
        const next = !on
          ? others
          : had
            ? others.map((r) => (r.emoji === emoji ? { ...r, actors: [...r.actors, me] } : r))
            : [...others, { emoji, actors: [me] }]
        return { ...x, reactions: next.filter((r) => r.actors.length > 0) }
      })
      const key = `${m.id} ${emoji}`
      const sent = (reacting.current.get(key) ?? afterSent(m.id))
        .then(() => api(`/messages/${m.id}/reactions/${encodeURIComponent(emoji)}`, { method: on ? 'PUT' : 'DELETE' }))
        .catch(() => {})
        .finally(() => {
          if (reacting.current.get(key) === sent) reacting.current.delete(key)
          after()
        })
      reacting.current.set(key, sent)
    },
    [meId, turn, after],
  )
  const edit = (m: Message, body: { type: 'doc'; content: unknown[] }) => {
    turn(m.id, (x) => ({ ...x, body, edited_at: new Date().toISOString() }))
    void afterSent(m.id)
      .then(() => api(`/messages/${m.id}`, { method: 'PATCH', body: JSON.stringify({ body }) }))
      .catch(() => {})
      .finally(after)
  }
  const remove = (m: Message) => {
    /* With answers it stays as a line, so the thread hangs off something. */
    turn(m.id, (x) => (Number(x.replies) > 0 ? { ...x, body: null, reactions: [], deleted: true } : null))
    void afterSent(m.id)
      .then(() => api(`/messages/${m.id}`, { method: 'DELETE' }))
      .catch(() => {})
      .finally(after)
  }
  const promote = async (m: Message) => {
    const title = wordsOf(saidIn(m)).slice(0, 120) || W.messageFrom(m.author_name)
    const r = await writingNow(
      afterSent(m.id).then(() =>
        api<{ id: string }>(`/messages/${m.id}/promote`, { method: 'POST', body: JSON.stringify({ to: 'task', title }) }),
      ),
    )
    setMade((had) => ({ ...had, [m.id]: r.id }))
  }
  return { react, edit, remove, promote, made }
}
