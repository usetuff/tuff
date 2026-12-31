import { useEffect, useRef, useState } from 'react'
import { SAYS } from '../../data/words.js'
import { api } from '../../data/api.js'
import { CHATS as W } from '../../words/chats.js'
import { CreateButton } from '../Create.jsx'
import { Avatar, Empty, GroupLabel, Hairline, PageTitle, Panel } from '../kit.jsx'
import { levelOf, RoomMark, roomCount, roomName, type Room } from '../Sidebar.jsx'
import { SCHEDULED as WS } from '../../words/scheduled.js'
import { useScheduled } from '../../data/scheduled.js'
import { ScheduledRow, unsentWhy } from './scheduledRows.jsx'
import { threadsNear, useThreadsUnread } from '../../data/threads.js'
import { THREADS } from '../../words/threads.js'
import { Icon } from '../icons.jsx'
import { keepHere } from '../../data/device.js'

/** Whether the list shows only rooms with something new — on this device. */
const ONLY_KEY = 'tracker:chats-unread-only'

/**
 * Every room this person is in — project channels, channels outside every
 * project, direct and group conversations — on a page of its own at
 * `/:ws/chat`, the way the Projects screen is every project. Its heading in
 * the column is the way here, as Projects' is; on a phone it is the Chat
 * tab. At its foot, in a section of their own, the direct conversations
 * whose other people have left: kept to be read, opened read-only as they
 * always were, and no longer places in the list. `docs/specs/sidebar.md`,
 * "The Chats page".
 *
 * Drawn from the rooms the app already holds, so it opens whole: there is
 * nothing here the column did not already have.
 */
export function Chats({
  rooms,
  left,
  loaded,
  settled,
  onOpen,
  onNear,
  onNew,
  onThreads,
}: {
  /** The rooms the column lists, those put away under "more" included. */
  rooms: Room[]
  /** The direct conversations with people who left. */
  left: Room[]
  loaded: boolean
  /** The server has answered: until then the rooms are the ones this device kept. */
  settled: boolean
  onOpen: (id: string) => void
  /** The pointer on a row: its room read ahead, as the column's are. */
  onNear?: ((id: string) => void) | undefined
  onNew: () => void
  /** The threads the reader is in. On a phone this is the way to them. */
  onThreads: () => void
}) {
  const scheduled = useScheduled()
  const threads = useThreadsUnread()
  /*
   * Only the rooms with something new in them.
   * Kept on this device. Which rooms is decided when the list opens or the
   * filter is turned on, and a room read meanwhile stays where it is until
   * the list is opened again: a row going from under the pointer is the
   * list moving under it. A room that becomes unread joins it, though not
   * while the pointer is on the list.
   */
  const [only, setOnlyNow] = useState(() => {
    try {
      return localStorage.getItem(ONLY_KEY) === '1'
    } catch {
      return false
    }
  })
  const kept = useRef(new Set<string>())
  const hovering = useRef(false)
  const decided = useRef(settled)
  const [, setLeft] = useState(0)
  const setOnly = (to: boolean) => {
    kept.current = new Set()
    setOnlyNow(to)
    try {
      keepHere(ONLY_KEY, to ? '1' : '0')
    } catch {
      /* Storage refused: the filter lasts as long as the page. */
    }
  }
  /*
   * Read on the screen before the server has it: each room's count as it
   * stood when Mark all as read was pressed, drawn as nothing until the
   * room's count is something else — the server's nought, or a message
   * arriving after.
   */
  const [cleared, setCleared] = useState(new Map<string, string>())
  const countKey = (r: Room) => `${r.unread ?? 0}|${r.mentions ?? 0}`
  const unread = (r: Room) => Number(r.unread ?? 0) > 0 && cleared.get(r.id) !== countKey(r)
  /* What the device kept can hold a room read since on another one: the first answer decides again. */
  if (settled && !decided.current) {
    decided.current = true
    /* Not the ones just marked read here: those rows stay where they are. */
    if (!hovering.current) kept.current = new Set([...kept.current].filter((id) => cleared.has(id)))
  }
  if (only && !hovering.current) for (const r of rooms) if (unread(r)) kept.current.add(r.id)
  const shown = only ? rooms.filter((r) => kept.current.has(r.id)) : rooms
  /* Once the server has a room at nothing it is forgotten here, or the next message, bringing the same count, would be drawn as nothing too. */
  useEffect(() => {
    const over = new Set(rooms.filter((r) => Number(r.unread ?? 0) === 0).map((r) => r.id))
    setCleared((had) => ([...had.keys()].some((id) => over.has(id)) ? new Map([...had].filter(([id]) => !over.has(id))) : had))
  }, [rooms])
  const waiting = rooms.filter(unread)
  const readAll = () => {
    if (waiting.length === 0) return
    setCleared((had) => new Map([...had, ...waiting.map((r) => [r.id, countKey(r)] as const)]))
    void api('/conversations/read', { method: 'POST', body: JSON.stringify({ ids: waiting.slice(0, 500).map((r) => r.id) }) }).catch(() =>
      setCleared(new Map()),
    )
  }
  return (
    <div className="flex h-full flex-col">
      <div data-foot className="min-h-0 flex-1 overflow-y-auto px-[var(--gutter)] pt-5 pb-6" style={{ scrollbarGutter: 'stable' }}>
        <div data-chats-page className="mx-auto flex w-full max-w-[800px] flex-col gap-8">
          <PageTitle
            action={
              /* On a phone this row is the Chat tab's head: the title is in the bar. */
              <div className="flex shrink-0 items-center gap-3">
                {waiting.length > 0 && (
                  <button
                    type="button"
                    data-testid="chats-read-all"
                    onClick={readAll}
                    className="shrink-0 text-base font-medium text-accent"
                  >
                    {W.markAllRead}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="chats-unread-only"
                  aria-pressed={only}
                  onClick={() => setOnly(!only)}
                  className="flex h-8 shrink-0 items-center rounded-full px-4 text-base font-medium"
                  style={{ background: only ? 'var(--accent)' : 'var(--track)', color: only ? 'var(--on-accent)' : 'var(--ink-2)' }}
                >
                  {W.unread}
                </button>
                <CreateButton label={W.start} testId="chat-list-new" onClick={onNew} />
              </div>
            }
          >
            {W.head}
          </PageTitle>
          <Panel>
            <button
              type="button"
              data-row
              data-testid="chats-threads"
              onClick={onThreads}
              onPointerEnter={threadsNear}
              className="flex w-full items-center gap-3 px-4 text-left"
              style={{ minHeight: 56 }}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-track text-ink-2">
                <Icon name="reply" size={16} />
              </span>
              <span className={`min-w-px flex-1 truncate text-base text-ink ${threads > 0 ? 'font-semibold' : 'font-medium'}`}>
                {THREADS.head}
              </span>
              {threads > 0 && (
                <span
                  data-threads-count
                  className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-track px-2 text-xs font-semibold text-ink-2 tabular-nums"
                >
                  {threads}
                </span>
              )}
            </button>
          </Panel>
          {/* What you scheduled, everywhere.
              Only when there is one; where one that could not go waits. */}
          {scheduled.length > 0 && (
            <section data-scheduled-chats className="flex flex-col gap-2">
              <GroupLabel>
                {WS.heading} · {scheduled.length}
              </GroupLabel>
              <Panel>
                {scheduled.map((s, i) => {
                  const r = [...rooms, ...left].find((x) => x.id === s.conversation_id)
                  return (
                    <div key={s.id} className="contents">
                      {i > 0 && <Hairline inset={12} />}
                      <div className="py-1">
                        <ScheduledRow
                          s={s}
                          projectId={r?.project_id ?? null}
                          people={[]}
                          where={r ? roomName(r) : WS.goneRoom}
                          {...(r ? { onOpen: () => onOpen(r.id) } : {})}
                        />
                        {s.unsent && <p className="pb-2 pl-9 pr-4 text-sm text-ink-3">{unsentWhy(s)}</p>}
                      </div>
                    </div>
                  )
                })}
              </Panel>
            </section>
          )}
          {loaded && rooms.length === 0 && left.length === 0 && <Empty>{SAYS.noConversations}</Empty>}
          {loaded && only && rooms.length > 0 && shown.length === 0 && <Empty>{W.noUnread}</Empty>}
          {shown.length > 0 && (
            <div
              onPointerEnter={() => (hovering.current = true)}
              onPointerLeave={() => {
                hovering.current = false
                setLeft((n) => n + 1)
              }}
            >
              <Panel>
                {shown.map((r, i) => (
                  <div key={r.id} className="contents">
                    {i > 0 && <Hairline inset={60} />}
                    <ChatRow r={r} onOpen={onOpen} onNear={onNear} read={cleared.get(r.id) === countKey(r)} />
                  </div>
                ))}
              </Panel>
            </div>
          )}
          {!only && left.length > 0 && (
            <section data-left-chats className="flex flex-col gap-2">
              <GroupLabel>
                {W.left} · {left.length}
              </GroupLabel>
              <p className="px-3 text-sm text-ink-3">{W.leftAbout}</p>
              <Panel>
                {left.map((r, i) => (
                  <div key={r.id} className="contents">
                    {i > 0 && <Hairline inset={60} />}
                    <ChatRow r={r} onOpen={onOpen} onNear={onNear} gone />
                  </div>
                ))}
              </Panel>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

/** One room: its face, its name, and what is waiting in it. */
function ChatRow({
  r,
  onOpen,
  onNear,
  gone = false,
  read = false,
}: {
  r: Room
  onOpen: (id: string) => void
  onNear?: ((id: string) => void) | undefined
  gone?: boolean
  /** Marked read here, before the server's count says so. */
  read?: boolean
}) {
  const n = read ? { count: 0, quiet: 0, fresh: false, urgent: false } : roomCount(r)
  const channel = r.channel ?? Boolean(r.project_id)
  return (
    <button
      data-row
      {...(gone ? { 'data-left-row': roomName(r) } : { 'data-chat-row': roomName(r) })}
      onClick={() => onOpen(r.id)}
      onPointerEnter={onNear ? () => onNear(r.id) : undefined}
      className="flex w-full items-center gap-3 px-4 text-left"
      style={{ minHeight: 56 }}
    >
      {channel ? (
        <RoomMark room={r} size={32} />
      ) : (
        /* Quieter for somebody who has gone, as an archived project's mark
           is on the Projects screen; and no presence, since they are not
           anywhere. */
        <span className={`flex shrink-0 ${gone ? 'opacity-60' : ''}`}>
          <Avatar
            name={roomName(r)}
            size={32}
            {...(r.other_id ? { id: r.other_id } : {})}
            url={r.other_avatar_url ?? null}
            {...(!gone && r.other_presence ? { presence: r.other_presence } : {})}
          />
        </span>
      )}
      <span
        className={`min-w-px flex-1 truncate text-base ${n.fresh && !gone ? 'font-semibold' : 'font-medium'}`}
        style={{ color: gone || levelOf(r) === 'none' ? 'var(--ink-2)' : 'var(--ink)' }}
      >
        {roomName(r)}
      </span>
      {/* A turned-down room's unread, grey and lighter, as the column draws
          it. Nothing on a room with people
          who left: nothing in it asks anything of anybody. */}
      {!gone && (n.count > 0 || n.quiet > 0) && (
        <span
          data-room-count
          data-quiet={n.count === 0 || undefined}
          className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-2 text-xs tabular-nums ${n.count > 0 ? 'font-semibold' : 'font-medium'}`}
          style={{
            background: n.urgent ? 'var(--danger)' : 'var(--track)',
            color: n.urgent ? '#fff' : n.count > 0 ? 'var(--ink-2)' : 'var(--ink-3)',
          }}
        >
          {n.count || n.quiet}
        </span>
      )}
    </button>
  )
}
