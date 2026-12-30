import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PersonInWorkspace } from '@tracker/shared-schema'
import { SAYS } from '../../data/words.js'
import { CHAT } from '../../words/chat.js'
import { CHATS } from '../../words/chats.js'
import { THREADS as W } from '../../words/threads.js'
import { roomThing } from '../../data/agentMessages.js'
import { onHeard } from '../../data/live.js'
import { goTo } from '../../data/route.js'
import {
  markThreadsRead,
  moreThreads,
  readThreads,
  takeWaiting,
  type Thread,
  turnThread,
  unfollowThread,
  useThreads,
} from '../../data/threads.js'
import { AgentMessagesThing } from '../agentMessages.jsx'
import { Avatar, Empty, EmptyState, PageTitle, Panel } from '../kit.jsx'
import { RoomMark, roomName, type Room } from '../Sidebar.jsx'
import { Beside, useSlideAside } from './beside.jsx'
import { hand, type Message } from './lines.jsx'
import { MessageRow } from './messageRow.jsx'
import { ThreadPane } from './thread.jsx'
import { threadReady } from './threadRead.js'
import { roomPeople, useMessageActs, useThreadRoom } from './threadRoom.js'
import { ROOM_KEEPS, useThreadWidth } from './threadWidth.js'

/** How long a thread stands on the screen before it has been read. */
const READ_AFTER = 1000

/**
 * The threads somebody is in, across every room, newest answer first.
 *
 * A thread opened stands beside the list as it stands beside a room, and is
 * the same pane with the same line to write on.
 */
export function Threads({
  rooms,
  people,
  meId,
  mayTask,
  mayDelete,
}: {
  /** Every room the reader is in, for a thread's face, name and rights. */
  rooms: Room[]
  /** The workspace's people, for the names behind a reaction. */
  people: PersonInWorkspace[]
  meId: string
  /** `task.create` and `content.edit.said` on a room's project. */
  mayTask: (projectId: string) => boolean
  mayDelete: (projectId: string) => boolean
}) {
  const { threads, next, unread, waiting, news: fresh } = useThreads()
  const box = useRef<HTMLDivElement>(null)
  const hovering = useRef(false)
  /* The hand is on the list, or it is read further down: nothing moves
     under it, and the head says there is something new. */
  const holding = useCallback(() => hovering.current || (box.current?.scrollTop ?? 0) > 8, [])

  /* Which one is open, for the page that comes while it is. */
  const opened = useRef<string | null>(null)
  useEffect(() => {
    const read = () => void readThreads(holding, () => opened.current).catch(() => {})
    read()
    return onHeard((kind) => {
      if (kind === 'thread') read()
    })
  }, [holding])
  /* What was waiting goes in once the list is let go of. */
  const letGo = () => {
    if (!holding()) takeWaiting()
  }

  /*
   * What was new when the list was opened, or came while it was: said
   * beside the room until the list is left, though it is read by then. A
   * mark going out from under the eye is the list changing as it is read.
   */
  const news = useRef(new Map<string, number>())
  for (const t of threads ?? []) if (t.unread > (news.current.get(t.id) ?? 0)) news.current.set(t.id, t.unread)

  const [open, setOpen] = useState<Thread | null>(null)
  opened.current = open?.id ?? null
  const live = open ? (threads?.find((t) => t.id === open.id) ?? open) : null
  /* Kept for the fifth of a second it takes to slide away — `Chat.tsx`. */
  const [leaving, setLeaving] = useState<Thread | null>(null)
  const shut = () => {
    if (live && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      setLeaving(live)
      setTimeout(() => setLeaving(null), 200)
    }
    setOpen(null)
  }
  /* With its answers and its room's people in hand, up to 400 ms, so the
     pane is drawn with what goes in it. */
  const openThread = (t: Thread) => {
    void Promise.all([
      threadReady(t.conversation_id, t.id),
      Promise.race([roomPeople(t.conversation_id).catch(() => null), new Promise((r) => setTimeout(r, 400))]),
    ]).then(() => {
      setLeaving(null)
      setOpen(t)
    })
  }

  /* Beside the list where both fit, over it where they do not — as a room. */
  const frame = useRef<HTMLDivElement>(null)
  const column = useRef<HTMLDivElement>(null)
  const [beside, setBeside] = useState(true)
  const paneWidth = useThreadWidth()
  useLayoutEffect(() => {
    const host = frame.current?.parentElement
    if (!host) return
    const measure = () => {
      const pad = getComputedStyle(host)
      setBeside(host.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) >= ROOM_KEEPS + paneWidth)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(host)
    return () => watch.disconnect()
  }, [paneWidth])
  const pane = live ?? leaving
  const wideFrame = Boolean(pane && beside)
  useSlideAside(column, frame, wideFrame)
  const paneRoom = pane ? rooms.find((r) => r.id === pane.conversation_id) : undefined

  return (
    <div className="flex h-full flex-col px-[var(--gutter)]">
      <div
        ref={frame}
        className={`mx-auto flex min-h-0 w-full flex-1 ${wideFrame ? 'max-w-[calc(824px+var(--thread-w,360px))]' : 'max-w-[800px]'}`}
      >
        <div
          ref={column}
          className={`relative min-w-px flex-1 flex-col ${live && !beside ? 'hidden' : 'flex'}`}
          /* Here and not on the scroller, so a hand going to the line that says there is something new is still on the list. */
          onPointerEnter={() => (hovering.current = true)}
          onPointerLeave={() => {
            hovering.current = false
            letGo()
          }}
        >
          <div
            ref={box}
            data-foot
            data-threads-page
            className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pt-5 pb-6"
            style={{ scrollbarGutter: 'stable' }}
            onScroll={(e) => {
              const el = e.currentTarget
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 600) void moreThreads().catch(() => {})
            }}
          >
            <PageTitle
              action={
                /* Its height is kept, so reading the last one moves nothing. */
                <span className="flex h-8 shrink-0 items-center">
                  {unread > 0 && (
                    <button
                      type="button"
                      data-testid="threads-read-all"
                      onClick={() => markThreadsRead('all')}
                      className="text-base font-medium text-accent"
                    >
                      {CHATS.markAllRead}
                    </button>
                  )}
                </span>
              }
            >
              {W.head}
            </PageTitle>
            {threads?.length === 0 && (
              <EmptyState art="inbox" title={W.empty}>
                {W.emptyAbout}
              </EmptyState>
            )}
            {threads?.map((t) => (
              <ThreadCard
                key={t.id}
                t={t}
                room={rooms.find((r) => r.id === t.conversation_id)}
                people={people}
                meId={meId}
                news={news.current.get(t.id) ?? 0}
                on={live?.id === t.id}
                sees={!waiting}
                mayTask={mayTask}
                mayDelete={mayDelete}
                onOpen={() => openThread(t)}
              />
            ))}
            {next && threads && threads.length > 0 && (
              <button type="button" onClick={() => void moreThreads().catch(() => {})} className="self-start px-3 text-base text-accent">
                {CHAT.showMore}
              </button>
            )}
          </div>
          {/* Over the list and not in it, so it moves nothing. */}
          {fresh && (
            <button
              type="button"
              data-testid="threads-new"
              onClick={() => {
                takeWaiting()
                box.current?.scrollTo({ top: 0 })
              }}
              className="absolute top-4 left-1/2 flex h-8 -translate-x-1/2 items-center rounded-full bg-accent px-4 text-base font-medium"
              style={{ color: 'var(--on-accent)', boxShadow: 'var(--card-shadow)' }}
            >
              {W.newReplies}
            </button>
          )}
        </div>
        {pane && (
          <Beside on={beside} shutting={!live} frame={frame}>
            {paneRoom ? (
              <OpenThread
                key={pane.id}
                t={pane}
                room={paneRoom}
                meId={meId}
                beside={beside}
                mayTask={mayTask}
                mayDelete={mayDelete}
                onClose={shut}
              />
            ) : (
              <Empty>{SAYS.noChannelHere}</Empty>
            )}
          </Beside>
        )}
      </div>
    </div>
  )
}

/** The message a thread hangs off, or one of its last answers, changed in the list. */
function turnIn(threadId: string) {
  return (id: string, how: (m: Message) => Message | null) =>
    turnThread(threadId, (t) => ({
      ...t,
      head: t.head.id === id ? (how(t.head) ?? t.head) : t.head,
      latest: t.latest.flatMap((m) => (m.id === id ? (how(m) ?? []) : [m])),
    }))
}

/** One thread in the list: its room, what it hangs off, its last answers. */
function ThreadCard({
  t,
  room,
  people,
  meId,
  news,
  on,
  sees,
  mayTask,
  mayDelete,
  onOpen,
}: {
  t: Thread
  room: Room | undefined
  people: PersonInWorkspace[]
  meId: string
  /** How many answers were new when the list was opened. */
  news: number
  /** Open beside the list. */
  on: boolean
  /** What is drawn is what the server has: standing on the screen reads it. */
  sees: boolean
  mayTask: (projectId: string) => boolean
  mayDelete: (projectId: string) => boolean
  onOpen: () => void
}) {
  const turn = useCallback((id: string, how: (m: Message) => Message | null) => turnIn(t.id)(id, how), [t.id])
  const after = useCallback(() => void readThreads().catch(() => {}), [])
  const acts = useMessageActs(meId, turn, after)
  const projectId = room?.project_id ?? null
  const hidden = Math.max(0, Number(t.head.replies ?? 0) - t.latest.length)

  /* Read once its answers have stood on the screen for a second — only when
     every new one is among those drawn. */
  const foot = useRef<HTMLDivElement>(null)
  const reads = sees && t.unread > 0 && t.unread <= t.latest.length
  useEffect(() => {
    const el = foot.current
    if (!reads || !el) return
    let timer: ReturnType<typeof setTimeout> | null = null
    let inView = false
    const settle = () => {
      if (inView && document.visibilityState === 'visible')
        timer ??= setTimeout(() => markThreadsRead([{ id: t.id, last_reply_at: t.last_reply_at }]), READ_AFTER)
      else if (timer) {
        clearTimeout(timer)
        timer = null
      }
    }
    const watch = new IntersectionObserver((seen) => {
      inView = seen[seen.length - 1]!.isIntersecting
      settle()
    })
    watch.observe(el)
    document.addEventListener('visibilitychange', settle)
    return () => {
      watch.disconnect()
      document.removeEventListener('visibilitychange', settle)
      if (timer) clearTimeout(timer)
    }
  }, [reads, t.id, t.last_reply_at])

  const row = (m: Message, i: number) => {
    const before = i > 0 ? t.latest[i - 1] : undefined
    return (
      <MessageRow
        key={m.id}
        m={m}
        sameHand={i > 0 && hand(before) === hand(m) && Date.parse(m.created_at) - Date.parse(before?.created_at ?? '') < 5 * 60_000}
        meId={meId}
        people={people}
        inThread
        onReact={acts.react}
        {...(projectId && mayTask(projectId) ? { onPromote: (x: Message) => void acts.promote(x) } : {})}
        made={acts.made[m.id]}
        mayDelete={projectId !== null && mayDelete(projectId)}
        projectId={projectId}
        roomId={t.conversation_id}
        onEdit={acts.edit}
        onDelete={acts.remove}
      />
    )
  }
  return (
    <section data-thread-card={t.id} data-open={on || undefined} className="flex shrink-0 flex-col gap-2">
      <div className="flex h-8 items-center gap-2 px-3">
        {/* The room, pressed to go to the message where it was said. */}
        <button
          type="button"
          data-thread-room
          onClick={() => goTo({ view: 'chat', roomId: t.conversation_id, messageId: t.id })}
          className="flex min-w-px items-center gap-2 text-base font-medium text-ink mouse:hover:underline"
        >
          {room &&
            ((room.channel ?? Boolean(room.project_id)) ? (
              <RoomMark room={room} size={20} />
            ) : (
              <Avatar
                name={room.others ?? CHATS.direct}
                size={20}
                {...(room.other_id ? { id: room.other_id } : {})}
                url={room.other_avatar_url ?? null}
              />
            ))}
          <span className="min-w-px truncate">{room ? roomName(room) : ''}</span>
        </button>
        {news > 0 && (
          <span data-thread-new className="flex h-5 shrink-0 items-center rounded-full bg-accent-soft px-2 text-xs font-medium text-accent">
            {W.fresh(news)}
          </span>
        )}
        <button
          type="button"
          data-testid="unfollow-thread"
          onClick={() => unfollowThread(t, W.unfollowed)}
          className="ml-auto flex h-8 shrink-0 items-center rounded-full px-3 text-sm text-ink-3 transition-colors mouse:hover:bg-[var(--hover)] mouse:hover:text-[var(--ink-2)]"
        >
          {W.unfollow}
        </button>
      </div>
      <Panel>
        <div className="flex flex-col gap-1 p-1">
          {row(t.head, -1)}
          {hidden > 0 && (
            <button
              type="button"
              data-testid="thread-more"
              onPointerEnter={() => void threadReady(t.conversation_id, t.id)}
              onClick={onOpen}
              className="flex items-center gap-3 px-3 py-1 text-left text-sm text-accent"
            >
              <span className="shrink-0 mouse:hover:underline">{W.more(hidden)}</span>
              <span aria-hidden className="h-px flex-1 bg-line" />
            </button>
          )}
          {t.latest.map(row)}
          <div ref={foot} />
          {/* The line it opens, drawn as one. */}
          <button
            type="button"
            data-testid="thread-reply"
            onPointerEnter={() => void threadReady(t.conversation_id, t.id)}
            onClick={onOpen}
            className="mx-3 mt-1 mb-3 flex h-10 items-center rounded-full bg-track px-4 text-left text-base text-ink-3 transition-colors mouse:hover:bg-[var(--hover)]"
          >
            {CHAT.reply}
          </button>
        </div>
      </Panel>
    </section>
  )
}

/** A thread open from the list: the pane a room opens, told what its room knows. */
function OpenThread({
  t,
  room,
  meId,
  beside,
  mayTask,
  mayDelete,
  onClose,
}: {
  t: Thread
  room: Room
  meId: string
  beside: boolean
  mayTask: (projectId: string) => boolean
  mayDelete: (projectId: string) => boolean
  onClose: () => void
}) {
  const here = useThreadRoom(room.id)
  const turn = useCallback((id: string, how: (m: Message) => Message | null) => turnIn(t.id)(id, how), [t.id])
  const { bump } = here
  const acts = useMessageActs(meId, turn, bump)
  const projectId = room.project_id ?? null
  const channel = room.channel ?? Boolean(room.project_id)
  const alone = !channel && Boolean(room.other_id)
  return (
    <AgentMessagesThing.Provider value={roomThing(room.id)}>
      <ThreadPane
        roomId={room.id}
        head={t.head}
        roomName={room.name ?? room.others ?? ''}
        backSaid={CHAT.back}
        meId={meId}
        people={here.people}
        projectId={projectId}
        beat={here.beat}
        beside={beside}
        onClose={onClose}
        onSent={() => {}}
        onReact={acts.react}
        onPromote={projectId && mayTask(projectId) ? (m) => void acts.promote(m) : undefined}
        made={acts.made}
        mayDelete={projectId !== null && mayDelete(projectId)}
        onEdit={acts.edit}
        onDelete={acts.remove}
        typists={here.typists}
        working={here.working}
        runs={here.runs}
        onTyping={() => here.sayTyping(t.id)}
        alsoTo={channel ? `#${roomName(room)}` : roomName(room)}
        atButton={!alone}
        otherId={alone ? (room.other_id ?? null) : null}
      />
    </AgentMessagesThing.Provider>
  )
}
