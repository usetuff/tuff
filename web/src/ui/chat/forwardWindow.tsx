import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Forwarded, PersonInWorkspace } from '@tracker/shared-schema'
import { api, newId, Refused } from '../../data/api.js'
import { offerUndo } from '../../data/undo.js'
import { MORE } from '../../data/words.js'
import { FORWARD as W } from '../../words/forward.js'
import { Icon } from '../glyphs.jsx'
import { Avatar, Dialog, findField, Hairline, usePhone } from '../kit.jsx'
import { oneOther, type Room, RoomMark, roomName } from '../Sidebar.jsx'
import { ForwardedBlock } from './forwarded.jsx'
import type { Message } from './lines.jsx'

/*
 * Where a message goes.
 *
 * Asked for from any row, in a room or a thread, and drawn once by the
 * shell, which already has every room and everybody: the window opens whole
 * on the first frame, and a row unmounted under it does not take it along.
 */
type Asked = { m: Message; roomId: string }
let asked: Asked | null = null
const heard = new Set<() => void>()
const put = (next: Asked | null) => {
  asked = next
  for (const f of heard) f()
}
const listen = (f: () => void) => {
  heard.add(f)
  return () => {
    heard.delete(f)
  }
}

export const askForward = (m: Message, roomId: string): void => put({ m, roomId })

export function ForwardHost({ rooms, people, meId }: { rooms: Room[]; people: PersonInWorkspace[]; meId: string }) {
  const at = useSyncExternalStore(listen, () => asked)
  return at ? <ForwardWindow key={at.m.id} {...at} rooms={rooms} people={people} meId={meId} onClose={() => put(null)} /> : null
}

type Target = { key: string; name: string; shown: string; room?: Room; person?: PersonInWorkspace }

/* As many as a hand scrolls through; a name brings the rest. */
const SHOWN = 60

/* Whether there is a file in it to open, for the line that says who will. */
const holdsFile = (n: unknown): boolean => {
  if (!n || typeof n !== 'object') return false
  const { attrs, content } = n as { attrs?: { fileId?: unknown }; content?: unknown }
  return typeof attrs?.fileId === 'string' || (Array.isArray(content) && content.some(holdsFile))
}

const isChannel = (r: Room) => r.channel ?? Boolean(r.project_id)

function ForwardWindow({
  m,
  roomId,
  rooms,
  people,
  meId,
  onClose,
}: Asked & { rooms: Room[]; people: PersonInWorkspace[]; meId: string; onClose: () => void }) {
  const phone = usePhone()
  const [q, setQ] = useState('')
  const [to, setTo] = useState<Target | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [trouble, setTrouble] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  /* The message's id, made once for this place and this note: a press after
     an answer that was lost asks for the same message, not a second one. */
  const sending = useRef<{ what: string; id: string } | null>(null)

  const w = q.trim().toLowerCase()
  const open = rooms.filter((r) => !r.project_archived && !r.others_gone)
  const channels: Target[] = open
    .filter((r) => !oneOther(r))
    .map((r) => ({ key: r.id, name: roomName(r), shown: isChannel(r) ? `#${roomName(r)}` : roomName(r), room: r }))
    .filter((t) => !w || t.shown.toLowerCase().includes(w))
    .slice(0, SHOWN)
  const persons: Target[] = people
    .filter((p) => p.actor_id !== meId)
    .map((p) => ({ key: p.actor_id, name: p.name, shown: p.name, person: p }))
    .filter((t) => !w || `${t.name} ${t.person?.title ?? ''}`.toLowerCase().includes(w))
    .slice(0, SHOWN)
  const all = [...channels, ...persons]

  /* What will go, as it will be read: a forward passes on what it carried. */
  const goes: Forwarded = m.forwarded ?? {
    body: m.body as Record<string, unknown>,
    author_id: m.author_id ?? null,
    author_name: m.author_name,
    author_avatar_url: m.author_avatar_url ?? null,
    at: m.created_at,
    from: null,
  }

  const files = holdsFile(goes.body)

  /* Out of a room not everybody may open, or into another project's: who
     will read it is said before it goes. Unknown is taken for closed. */
  const source = rooms.find((r) => r.id === roomId)
  const closed = !source || !isChannel(source) || !source.project_id || Boolean(source.chosen)
  const wider = to && to.room?.id !== roomId && (closed || to.room?.project_id !== source?.project_id)
  const says = wider
    ? to.person
      ? (files ? W.oneWillRead : W.oneWillReadOnly)(to.name)
      : (files ? W.everyoneWillRead : W.everyoneWillReadOnly)(to.shown)
    : closed
      ? W.closed
      : null

  const step = (by: 1 | -1) => {
    if (all.length === 0) return
    const i = all.findIndex((t) => t.key === to?.key)
    setTo(all[i < 0 ? (by > 0 ? 0 : all.length - 1) : (i + by + all.length) % all.length]!)
  }
  useEffect(() => {
    if (to) list.current?.querySelector(`[data-forward-to="${CSS.escape(to.key)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [to])

  /* The window waits for the answer rather than closing on the press: a
     workspace that is full is said here, where the note still is. */
  const send = async () => {
    if (!to || busy) return
    setBusy(true)
    setTrouble(null)
    try {
      const conversation_id = to.room
        ? to.room.id
        : (await api<{ id: string }>('/conversations/direct', { method: 'POST', body: JSON.stringify({ actor_ids: [to.key] }) })).id
      const lines = note
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
      const what = JSON.stringify([conversation_id, lines])
      if (sending.current?.what !== what) sending.current = { what, id: newId() }
      const id = sending.current.id
      await api(`/messages/${m.id}/forward`, {
        method: 'POST',
        body: JSON.stringify({
          conversation_id,
          id,
          ...(lines.length
            ? { note: { type: 'doc', content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) } }
            : {}),
        }),
      }).catch((e: unknown) => {
        /* Ours, and there already: the press before this one arrived. */
        if (!(e instanceof Refused && (e.said as { error?: { code?: string } } | undefined)?.error?.code === 'conflict')) throw e
      })
      onClose()
      offerUndo(W.sent(to.shown), Promise.resolve(), () => api(`/messages/${id}`, { method: 'DELETE' }))
    } catch (e) {
      setBusy(false)
      setTrouble(e instanceof Refused && e.status === 413 ? W.full : W.failed)
    }
  }

  const row = (t: Target) => {
    const on = to?.key === t.key
    return (
      <button
        key={t.key}
        type="button"
        role="option"
        aria-selected={on}
        data-forward-to={t.key}
        onClick={() => setTo(t)}
        className={`flex w-full shrink-0 items-center gap-3 rounded-[var(--r-row)] px-2 text-left ${phone ? 'h-11' : 'h-10'} ${on ? 'bg-accent-soft' : 'mouse:hover:bg-[var(--hover)]'}`}
      >
        {t.person ? (
          <Avatar name={t.name} id={t.key} url={t.person.avatar_url} size={24} />
        ) : isChannel(t.room!) ? (
          <RoomMark room={t.room!} size={24} />
        ) : (
          <Avatar name={t.name} size={24} />
        )}
        <span className="min-w-px flex-1 truncate text-base text-ink">{t.shown}</span>
        {t.room?.chosen && <Icon name="lock" size={16} className="shrink-0 text-ink-3" />}
        <Icon name="check" size={16} className={`shrink-0 text-accent ${on ? '' : 'invisible'}`} />
      </button>
    )
  }
  const group = (name: string, rows: Target[]) =>
    rows.length > 0 && (
      <>
        <div className="px-2 pt-2 pb-1 text-sm text-ink-3">{name}</div>
        {rows.map(row)}
      </>
    )

  return (
    <Dialog
      title={W.head}
      testId="forward-window"
      onClose={onClose}
      held={busy}
      footer={
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <span role="alert" className="min-w-px flex-1 text-sm text-danger">
            {trouble}
          </span>
          <button type="button" disabled={busy} onClick={onClose} className="h-8 shrink-0 px-3 text-base font-medium text-ink-2">
            {MORE.cancel}
          </button>
          <button
            type="button"
            data-testid="forward-send"
            disabled={!to || busy}
            onClick={() => void send()}
            className="flex h-8 shrink-0 items-center bg-accent px-4 text-base font-medium disabled:opacity-40"
            style={{ borderRadius: 'var(--r-pill)', color: 'var(--on-accent)' }}
          >
            {W.forward}
          </button>
        </div>
      }
    >
      <div
        className="flex flex-col"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            void send()
          }
        }}
      >
        <label className="flex items-center gap-2 px-4 py-3">
          <Icon name="search" size={16} className="text-ink-3" />
          <input
            {...findField}
            autoFocus={!phone}
            data-testid="forward-find"
            className="min-w-px flex-1 bg-transparent text-base text-ink outline-none placeholder:text-[var(--ink-3)]"
            placeholder={W.find}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.metaKey || e.ctrlKey) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                step(e.key === 'ArrowDown' ? 1 : -1)
              } else if (e.key === 'Enter' && all[0]) {
                e.preventDefault()
                if (!to || !all.some((t) => t.key === to.key)) setTo(all[0])
              }
            }}
          />
        </label>
        <Hairline inset={16} />
        {/* One height whatever is found, so nothing under it moves while a name is typed. */}
        <div ref={list} role="listbox" aria-label={W.find} className="flex h-52 shrink-0 flex-col overflow-y-auto px-2 pb-2">
          {group(W.channels, channels)}
          {group(W.people, persons)}
          {all.length === 0 && <p className="px-2 py-3 text-sm text-ink-3">{W.nothing}</p>}
        </div>
        <Hairline inset={16} />
        <textarea
          data-testid="forward-note"
          rows={2}
          maxLength={4000}
          className="mx-4 my-3 h-12 shrink-0 resize-none bg-transparent text-base text-ink outline-none placeholder:text-[var(--ink-3)]"
          placeholder={W.note}
          aria-label={W.note}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div data-testid="forward-preview" className="mx-4 mb-3 max-h-40 shrink-0 overflow-y-auto">
          <ForwardedBlock f={goes} still />
        </div>
        {/* Its room is kept from the first frame wherever it can be needed:
            the window is one height before and after somewhere is chosen. */}
        <p data-testid="forward-warning" aria-live="polite" className="line-clamp-2 h-10 shrink-0 px-4 text-sm text-ink-2">
          {says}
        </p>
      </div>
    </Dialog>
  )
}
