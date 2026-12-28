import { AgentMessagesThing } from './agentMessages.jsx'
import { roomThing } from '../data/agentMessages.js'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BAR, SAYS } from '../data/words.js'
import { CHAT as W } from '../words/chat.js'
import { Icon } from './glyphs.jsx'
import { Avatar, Find, PageTitle, Resizer, Segments, Toolbar } from './kit.jsx'
import { PersonFace } from './PersonCard.jsx'
import { RoomNotify, asChannelName } from './Channels.jsx'

import { ProjectMark } from './icons.jsx'
import { markOfRoom, roomCount, roomName, type Room as Conversation } from './Sidebar.jsx'
import { LABEL } from '../data/tools.js'
import { ThreadPane } from './chat/thread.jsx'
import { FirstAndMore, Round } from './chat/roomPeople.jsx'
import { roomView } from './chat/roomView.jsx'
import { useRoomTools } from './chat/useRoomTools.jsx'
import { useRoomHistory } from './chat/useRoomHistory.js'
import { SharedPane, readShared, sharedReady } from './chat/sharedPane.jsx'
import { type SharedKind } from '../data/route.js'
import type { SharedInRoom } from '@tracker/shared-schema'
import { type Message } from './chat/lines.jsx'
import { ROOM_KEEPS, THREAD_MAX, THREAD_MIN, THREAD_W, setThreadWidth, threadDragging, useThreadWidth } from './chat/threadWidth.js'

/* What a project's room's one-row bar keeps for the four round buttons
   shut — 36 each and 8 between — and for the channel's name and its
   people, which give way inside it. `docs/specs/room-people.md`. */
const SHUT_CONTROLS = 4 * 36 + 3 * 8
const NAME_KEEPS = 320

/**
 * Chat around the work.
 *
 * A project has one channel by default; extra ones are made inside it and do
 * not live apart from it. A room for a few people is a different room on the
 * same project rather than the same room with a filter — a filter is
 * something somebody forgets, and the people left out never find out.
 */
export type ChatProps = {
  /**
   * A message to open the room at, from its address — found in search:
   * read back to it and lit, a reply in its thread.
   */
  at?: { id: string; thread: string | null } | undefined
  /** Who is reading, so the line counts what they have not said themselves. */
  meId?: string | undefined
  /** Inside a project: its rooms, with a switcher. */
  projectId?: string
  /** From the sidebar: one room, already chosen. */
  conversationId?: string
  /**
   * Every room this person is in, if the caller already has it.
   *
   * The sidebar fetches this list on every load of the app, and this screen
   * used to fetch it again — the same query, the slowest one in the product,
   * run twice to open one room. Given it, nothing is asked for.
   */
  all?: Conversation[] | undefined
  /* `channel.create` and `channel.delete` on this project. Both default to
     off: this screen is also reached from the sidebar, where there is no
     project to hold either, and a button that appears by default is a button
     somebody presses and is refused. */
  canMake?: boolean
  canDelete?: boolean
  /** `task.create` on this project, for Make a task on a message. */
  canMakeTask?: boolean
  /** `content.edit.said` here: deleting what somebody else said in a
      project's room — `docs/specs/message-edit.md`. */
  canDeleteSaid?: boolean
  /** A room renamed, its people changed or thrown away: the list that the
      sidebar draws is the caller's, so the caller asks again. */
  onRoomsChanged?: (() => Promise<void>) | undefined
  /** The room on screen was thrown away. */
  onRoomGone?: (() => void) | undefined
  /** A thread opened beside the room, or closed: the project's bar widens
      with the two of them — `docs/specs/chat-threads.md`. */
  onWide?: ((wide: boolean) => void) | undefined
  /** The room of this project the address names — `/:ws/:project/messages/:room`. */
  open?: string | undefined
  /**
   * The room on the screen changed: pressed (a step in the history), or
   * settled on because the address named none (`settle`, which replaces it).
   * The address is what the sidebar lights its row from.
   */
  onRoom?: ((id: string, how?: 'settle') => void) | undefined
  /** On a phone, where the app's bar steps aside in a room: back to the
      rooms, from the room's own head. */
  onBack?: (() => void) | undefined
  /** Beside the work: what ends the room's
      head in place of its own controls — Open in Chat and Close. */
  ends?: React.ReactNode
  /** What was shared in the room, open beside it at this tab — from the
      address. */
  shared?: SharedKind | undefined
  /** Opened at a tab, or closed with null: a step in the address. Absent,
      the room has no way to it. */
  onShared?: ((kind: SharedKind | null, roomId: string) => void) | undefined
}

export function Chat({
  projectId,
  conversationId,
  all,
  meId,
  canMake = false,
  canDelete = false,
  canMakeTask = false,
  canDeleteSaid = false,
  onRoomsChanged,
  onRoomGone,
  onWide,
  open,
  onRoom,
  onBack,
  at,
  ends,
  shared: sharedAsked,
  onShared,
}: ChatProps) {
  const {
    setFetched,
    messages,
    setMessages,
    ready,
    listedSelf,
    thread,
    setThread,
    field,
    broad,
    phone,
    members,
    few,
    setMembersBeat,
    bottom,
    sheet,
    back,
    setBack,
    fetching,
    atBottom,
    keep,
    mark,
    column,
    pinning,
    rooms,
    roomId,
    setRoomId,
    readsAsked,
    readDrawn,
    unreadHeld,
    heard,
    load,
    older,
    ahead,
    place,
    newer,
    toPresent,
    pin,
    beat,
    setBeat,
    typists,
    working,
    runs,
    sayTyping,
  } = useRoomHistory({ projectId, conversationId, all, meId, open, onRoom })
  const {
    room,
    alone,
    group,
    refreshRooms,
    newCount,
    firstNew,
    attach,
    send,
    delivery,
    head,
    shutThread,
    paneHead,
    openThread,
    words,
    setWords,
    asked,
    hits,
    hitsNext,
    moreHits,
    reach,
    jumpToDay,
    toRecent,
    frame,
    beside,
    react,
    markUnread,
    made,
    canPromote,
    promote,
    edit,
    remove,
    mayDeleteSaid,
    newChannel,
    people,
    settings,
  } = useRoomTools({
    projectId,
    conversationId,
    meId,
    sharedOpen: Boolean(sharedAsked && onShared && !ends),
    onRoomsChanged,
    onRoomGone,
    onWide,
    at,
    canMake,
    canDelete,
    canMakeTask,
    canDeleteSaid,
    setFetched,
    messages,
    setMessages,
    ready,
    thread,
    setThread,
    field,
    broad,
    phone,
    members,
    few,
    setMembersBeat,
    sheet,
    back,
    setBack,
    fetching,
    atBottom,
    keep,
    mark,
    pinning,
    rooms,
    roomId,
    setRoomId,
    readsAsked,
    readDrawn,
    unreadHeld,
    heard,
    load,
    ahead,
    place,
    toPresent,
    pin,
    setBeat,
  })

  /*
   * What was shared in the room, where a thread would stand — beside the
   * room, or over it where there is no beside. One of the two at a time: a
   * thread opened closes it, and it opened closes the thread.
   */
  const shared = sharedAsked && onShared && room && roomId && !ends ? sharedAsked : undefined
  /*
   * The panel on its way shut, beside the room: kept on the screen for the
   * fifth of a second it takes to slide away, as a thread is, and the room
   * widens once it has gone.
   *
   * Worked out while drawing, not in an effect after it: from an effect
   * there was one frame with neither the panel nor its leaving, the room
   * drawn wide and then narrow again — every picture in it laid out twice.
   */
  type Open = { kind: NonNullable<typeof shared>; room: string }
  const live: Open | null = shared && roomId ? { kind: shared, room: roomId } : null
  const [seenShared, setSeenShared] = useState<Open | null>(live)
  const [sharedLeaving, setSharedLeaving] = useState<Open | null>(null)
  if (seenShared?.kind !== live?.kind || seenShared?.room !== live?.room) {
    setSeenShared(live)
    if (live) setSharedLeaving(null)
    else if (seenShared && seenShared.room === roomId && !paneHead && matchMedia('(prefers-reduced-motion: no-preference)').matches)
      setSharedLeaving(seenShared)
  }
  useEffect(() => {
    if (!sharedLeaving) return
    const t = setTimeout(() => setSharedLeaving(null), 200)
    return () => clearTimeout(t)
  }, [sharedLeaving])
  const sharedShown = shared ?? (sharedLeaving && sharedLeaving.room === roomId ? sharedLeaving.kind : undefined)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a thread opening is what closes it, nothing else
  useEffect(() => {
    if (thread && shared && roomId) onShared?.(null, roomId)
  }, [thread])
  // biome-ignore lint/correctness/useExhaustiveDependencies: it opening is what closes the thread, nothing else
  useEffect(() => {
    if (shared) setThread(null)
  }, [shared])
  /* A row pressed: the room opened at its message. Beside the room the
     list stays, to press the next one; over it, or for a reply, whose
     thread takes the place, it goes. */
  const fromShared = (it: SharedInRoom) => {
    if (!roomId) return
    if (!beside || it.parent_id) onShared?.(null, roomId)
    void reach({ id: it.message_id, parent_id: it.parent_id } as Message)
  }
  /* The way to it, among the room's controls — read ahead under the
     pointer, and the press waits for the first page, up to 400 ms, so it
     opens with its list. */
  const sharedButton = () =>
    onShared &&
    roomId &&
    !ends && (
      <button
        type="button"
        data-testid="open-shared"
        aria-label={W.shared}
        title={W.shared}
        aria-pressed={Boolean(shared)}
        onPointerEnter={() => void readShared(roomId, shared ?? 'media').catch(() => {})}
        onClick={() => (shared ? onShared(null, roomId) : void sharedReady(roomId, 'media').then(() => onShared('media', roomId)))}
        className="flex size-9 shrink-0 items-center justify-center rounded-full"
        style={{ color: shared ? 'var(--accent)' : 'var(--ink-2)', background: 'var(--track)' }}
      >
        <Icon name="image" size={16} />
      </button>
    )

  /*
   * The room's head, one for both ways in — `docs/specs/room-people.md`.
   *
   * Opened from the sidebar it is the bar across the sheet. Inside a
   * project, wider than a phone, it is that bar too, laid where the tool's
   * bar is — the project's head, across the sheet with the line under it —
   * and it carries what only a project's room needs as well: "Chat", its
   * plus and the channels. It was two different heads for one room: a line
   * of names and three bare marks under the project's tabs, with the
   * magnifier up on the tabs' bar, against a name, its people and four
   * round buttons from the sidebar.
   */
  const inProject = !conversationId
  const bar = inProject && !phone
  /* A channel's mark and name, on one centre; a group's name is all of its people, and on a
     phone that is the first of them and how many more. Inside a
     project the name is the channel's alone, as the switcher says it: the
     project is the screen it is on. `display` gives the second heading the
     first's tracking and leading, so the two read alike. */
  const Title = inProject ? 'h2' : 'h1'
  const marked = Boolean(room && (room.channel ?? Boolean(room.project_id)))
  const titled = (pad: string) =>
    room && (
      <Title
        data-room-title
        className={`display min-w-px ${pad} text-lg font-medium ${marked ? 'flex items-center gap-2' : group && phone ? 'flex' : 'truncate'} text-ink`}
      >
        {marked && <ProjectMark {...markOfRoom(room)} size={20} />}
        {group && phone ? (
          <FirstAndMore names={(room.others ?? '').split(', ')} />
        ) : marked ? (
          <span className="min-w-px truncate">{inProject ? asChannelName(room.name ?? 'main') : roomName(room)}</span>
        ) : (
          roomName(room)
        )}
      </Title>
    )
  /* Its controls, round, at the end of the head: find, what was shared,
     how loud it is, and its settings — the gear too on a phone, where it
     sat on the row of names and the names ran under it. */
  const controls = room && (
    <span className="ml-auto flex shrink-0 items-center gap-2">
      {ends ?? (
        <>
          <Find value={words} onChange={setWords} label={inProject ? W.findInChannel : W.findInConversation} testId="find-room" />
          {sharedButton()}
          <RoomNotify round room={room} onChanged={refreshRooms} />
          {!alone && settings}
        </>
      )}
    </span>
  )
  /*
   * The room and what stands beside it, widened at once rather than eased.
   *
   * The frame used to ease its width while the pane beside it grew from
   * nothing, so the room kept its width — until the window was too narrow
   * for both, and then the room's column changed width on every frame of
   * the fifth of a second: each picture in it was laid out again each frame
   * and stepped through its sizes as the panel shut. Now the frame takes
   * its new width in one step and the room's pictures are laid out once;
   * what moves is drawn with transform — the room sliding from where it
   * stood to where it now stands, the pane sliding in or out beside it.
   * And it stays wide until the pane has gone, so on the way shut the room
   * is not squeezed under a pane still leaving. `docs/specs/chat-threads.md`.
   */
  const wideFrame = Boolean((paneHead || sharedShown) && beside)
  const held = wideFrame ? 'max-w-[calc(824px+var(--thread-w,360px))]' : 'max-w-[800px]'
  const roomColumn = useRef<HTMLDivElement>(null)
  const wasWide = useRef(wideFrame)
  const paneWidth = useThreadWidth()
  // biome-ignore lint/correctness/useExhaustiveDependencies: the frame changing width is what slides the room; the pane's width is read as it is then
  useLayoutEffect(() => {
    if (wasWide.current === wideFrame) return
    wasWide.current = wideFrame
    const column = roomColumn.current
    const host = frame.current?.parentElement
    if (!column || !host || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return
    /* Where it stood, worked out rather than remembered: the frame is
       centred in its host, so its left edge moved by half of what its
       width did. */
    const pad = getComputedStyle(host)
    const inner = host.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight)
    const half = (Math.min(inner, 824 + paneWidth) - Math.min(inner, 800)) / 2
    if (half < 1) return
    column.animate([{ transform: `translateX(${wideFrame ? half : -half}px)` }, { transform: 'translateX(0)' }], {
      duration: 200,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    })
  }, [wideFrame])
  /* A thread or what was shared over the room on a narrow window: the
     room's head goes with the room. */
  const covered = Boolean(head || shared) && !beside

  /* The bar the tasks have: the name and a round plus beside it — TRA-98.
     On a phone, and in the drawer's width, the name is the tab menu's;
     on a phone the plus goes to the end of the row, where what it opens
     has room to open into.

     An extra room is made inside the project and does not live apart from
     it. A room for a few people is a different room on the same project
     rather than the same room with a filter. */
  const toolName = useRef<HTMLSpanElement>(null)
  const tool = (
    <span ref={toolName} className={`flex shrink-0 items-center gap-3 ${bar && broad ? 'pl-2' : ''}`}>
      <PageTitle>{LABEL.messages}</PageTitle>
      {(broad || bar) && newChannel}
    </span>
  )
  /*
   * Tabs and not a menu.
   *
   * A project has two or three rooms and they are read against each other —
   * which one has something in it, which one you are in. A menu shows one
   * at a time and hides that comparison behind a click.
   */
  const strip = useRef<HTMLDivElement>(null)
  const switcher = rooms.length > 0 && (
    /* Shrinks and scrolls rather than spilling over the tab menu on a
       phone, where a third room is wider than the bar. */
    <div ref={strip} className="flex min-w-px overflow-x-auto [scrollbar-width:none]">
      <Segments
        /*
         * Each room says what is waiting in it.
         *
         * The Chat tab counts every room of the project, so reading one of
         * two rooms leaves a 1 on the tab with nothing under it saying where
         * — which reads as a badge that did not clear. The strip is the only
         * place that can answer it: the tab says there is something in Chat,
         * and this says which room.
         *
         * The room being read is zero whatever the last fetch said, the same
         * rule the sidebar goes by: nothing to undo if the server is slow and
         * nothing to go stale if it never answers.
         */
        items={rooms.map((r) => ({
          key: r.id,
          label: asChannelName(r.name ?? 'main'),
          attrs: { 'data-room': asChannelName(r.name ?? 'main') },
          count: r.id === roomId ? 0 : roomCount(r).count,
        }))}
        value={roomId ?? ''}
        onPick={(id) => {
          setRoomId(id)
          setThread(null)
        }}
      />
    </div>
  )

  /*
   * One row where it fits, two where it does not.
   *
   * One row is the tool's name and plus, the channel's name and people, the
   * switcher and the four buttons. Whether that fits is measured, not a
   * breakpoint: what the row must hold whichever channel is open — the
   * tool's name, the widest the switcher has been for these channels (a
   * count arriving widens it), the four buttons shut — and a fixed share
   * for the channel's name and people, which give way inside it. Never the
   * open channel's own name, so picking another one never moves the bar
   * between one row and two. Going back to one row asks for thirty-two
   * more than staying there does, so a width on the line does not flicker.
   */
  const [barBox, setBarBox] = useState<HTMLDivElement | null>(null)
  const [oneRow, setOneRow] = useState(true)
  /* In the drawer's width the project's tab menu stands on the bar's left,
     beside the first row; the second runs under it to the sheet's edge,
     by as much as the menu takes. */
  const [under, setUnder] = useState(0)
  const widest = useRef({ rooms: '', strip: 0 })
  const roomIds = rooms.map((r) => r.id).join()
  const counts = rooms.map((r) => (r.id === roomId ? 0 : roomCount(r).count)).join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: the rooms and their counts are what widen the strip; read through refs
  useLayoutEffect(() => {
    if (!barBox) return
    const decide = () => {
      if (widest.current.rooms !== roomIds) widest.current = { rooms: roomIds, strip: 0 }
      widest.current.strip = Math.max(widest.current.strip, strip.current?.scrollWidth ?? 0)
      const need = (toolName.current?.offsetWidth ?? 0) + widest.current.strip + SHUT_CONTROLS + NAME_KEEPS + 3 * 16
      const width = barBox.clientWidth
      setOneRow((was) => (was ? width >= need : width >= need + 32))
      const head = barBox.closest('[data-project-head]')
      setUnder(head ? Math.max(0, Math.round(barBox.getBoundingClientRect().left - head.getBoundingClientRect().left - 8)) : 0)
    }
    decide()
    const seen = new ResizeObserver(decide)
    seen.observe(barBox)
    return () => seen.disconnect()
  }, [barBox, roomIds, counts, broad])

  return (
    <AgentMessagesThing.Provider value={roomId ? roomThing(roomId) : null}>
      {/*
        The room's head inside a project, across the sheet on the project's
        own head, where the tool's bar is — one row, or two when one will
        not hold it: the tool's name, its plus and the channels over the
        channel's name, its people and its buttons.

        Drawn whole: the name and the people are filled in when they arrive,
        in a row of the buttons' height. A channel picked on the switcher
        changes it in place — the name and the people give way, the buttons
        keep their place at the end.
      */}
      {bar && (
        <Toolbar>
          <div ref={setBarBox} data-room-head data-rows={oneRow ? 1 : 2} className="flex w-full min-w-px flex-col gap-2">
            {oneRow ? (
              <div className="flex h-9 min-w-px items-center">
                {tool}
                {titled('ml-4')}
                {people && <span className="ml-2 flex min-w-px items-center">{people}</span>}
                <span className="ml-auto flex shrink-0 items-center gap-4 pl-4">
                  {switcher}
                  {controls}
                </span>
              </div>
            ) : (
              <>
                <div className="flex h-9 min-w-px items-center">
                  {tool}
                  <span className="ml-auto flex min-w-px pl-4">{switcher}</span>
                </div>
                <div className="flex h-9 min-w-px items-center" style={under ? { marginLeft: -under } : undefined}>
                  {titled('pl-2')}
                  {people && <span className="ml-2 flex min-w-px items-center">{people}</span>}
                  {controls}
                </div>
              </>
            )}
          </div>
        </Toolbar>
      )}
      {/*
        On a phone the tool's bar is the tab menu, the switcher and the
        plus, and the room's people and its four buttons are a row under it:
        the switcher just above already names the channel, and the row has
        the width for the people or the name, not both. Drawn as soon as the
        screen is, at the buttons' height, filled when the names arrive.
      */}
      {inProject && phone && (
        <div data-room-head className={`mb-3 flex h-9 w-full shrink-0 items-center gap-2 ${covered ? 'hidden' : ''}`}>
          {people && <span className="flex min-w-px items-center">{people}</span>}
          {controls}
        </div>
      )}
      {/*
       * A reading column down the middle of the screen.
       *
       * A line of chat is one sentence, and at 1200px a sentence runs the width
       * of the window and the eye loses the start of the next one. Centred
       * rather than left-aligned: a room is the only tool here that is read
       * rather than scanned, and a column of text with the whole window to one
       * side of it reads as a thing that failed to fill its space.
       */}
      <div ref={frame} className={`mx-auto flex w-full ${inProject ? 'min-h-0 flex-1' : 'h-full'} ${held}`}>
        {/* The room. Kept, not unmounted, while a thread is over it on a narrow
        screen — coming back is to where it was read to. */}
        <div ref={roomColumn} className={`min-w-px flex-1 flex-col ${covered ? 'hidden' : 'flex'}`}>
          {conversationId && room && (
            /* One bar across the whole sheet, as an open task has: the room,
             who is in it, and its controls as round buttons at the end — on
             the bar `RoomBar` lays above the room (`App.tsx`), not in the
             reading column. `docs/specs/room-people.md`. */
            <Toolbar>
              {onBack && (
                <button
                  type="button"
                  aria-label={W.back}
                  data-testid="room-back"
                  onClick={onBack}
                  className="flex shrink-0 transition-transform active:scale-[0.94]"
                >
                  <Round icon="chevL" />
                </button>
              )}
              {alone ? (
                <PersonFace actorId={room.other_id ?? ''} name={room.others ?? ''} meId={meId}>
                  <span data-dm-head className="flex min-w-px items-center gap-2 pl-2">
                    <Avatar
                      name={room.others ?? 'Direct'}
                      id={room.other_id ?? ''}
                      url={members.find((x) => x.actor_id === room.other_id)?.avatar_url ?? null}
                      size={28}
                      {...(room.other_presence ? { presence: room.other_presence } : {})}
                    />
                    <h1 className="truncate text-lg font-medium text-ink">{room.others}</h1>
                  </span>
                </PersonFace>
              ) : (
                titled('pl-2')
              )}
              {people && !phone && <span className="ml-2 flex min-w-px items-center">{people}</span>}
              {controls}
            </Toolbar>
          )}

          {inProject && phone && (
            <Toolbar>
              <span className="mr-auto flex shrink-0">{tool}</span>
              {switcher}
              {!broad && newChannel}
            </Toolbar>
          )}

          {/*
          Who is in the room, said out loud, on its own line under the head
          when the room was opened from the sidebar on a phone: the head
          there has the width for the name alone.

          It was never said anywhere: a channel for four people out of nine
          looked exactly like one for all nine, and the only way to find out
          was to say something in it and see who answered. Its height is
          reserved and filled when the names arrive.
        */}
          {conversationId && room && !alone && phone && (
            <div className="flex h-6 shrink-0 items-center gap-2 pb-3 box-content max-md:px-2">{people}</div>
          )}

          {(all ? true : listedSelf) && !room && <p className="text-base text-ink-2">{SAYS.noChannelHere}</p>}

          {roomView({
            meId,
            messages,
            ready,
            thread,
            field,
            members,
            bottom,
            sheet,
            atBottom,
            column,
            pinning,
            roomId,
            load,
            older,
            ahead,
            newer,
            toPresent,
            room,
            newCount,
            firstNew,
            attach,
            send,
            delivery,
            openThread,
            asked,
            hits,
            hitsNext,
            moreHits,
            reach,
            jumpToDay,
            toRecent,
            react,
            markUnread,
            made,
            canPromote,
            promote,
            edit,
            remove,
            mayDeleteSaid,
            typists,
            working,
            runs,
            sayTyping,
            phone,
          })}
        </div>
        {sharedShown && !paneHead && room && roomId && (
          <Beside on={beside} shutting={!shared} frame={frame}>
            <SharedPane
              key={roomId}
              roomId={roomId}
              roomName={(room.channel ?? Boolean(room.project_id)) ? `#${roomName(room)}` : roomName(room)}
              kind={sharedShown}
              beside={beside}
              onKind={(k) => onShared?.(k, roomId)}
              onClose={() => onShared?.(null, roomId)}
              onReach={fromShared}
            />
          </Beside>
        )}
        {paneHead && room && roomId && (
          <Beside on={beside} shutting={!head} frame={frame}>
            <ThreadPane
              roomId={roomId}
              head={paneHead}
              roomName={room.name ?? room.others ?? ''}
              meId={meId}
              people={members}
              projectId={room.project_id ?? null}
              beat={beat}
              beside={beside}
              onClose={shutThread}
              onSent={() => void load()}
              onReact={react}
              onUnread={markUnread}
              onPromote={canPromote ? promote : undefined}
              made={made}
              mayDelete={mayDeleteSaid}
              onEdit={edit}
              onDelete={remove}
              typists={typists}
              working={working}
              runs={runs}
              onTyping={() => sayTyping(paneHead.id)}
              alsoTo={(room.channel ?? Boolean(room.project_id)) ? `#${roomName(room)}` : roomName(room)}
              atButton={!alone}
              otherId={alone ? (room.other_id ?? null) : null}
              onAlso={{
                put: (m) => setMessages((had) => [...had, m].sort((a, b) => a.created_at.localeCompare(b.created_at))),
                drop: (id) => setMessages((had) => had.filter((m) => m.id !== id)),
              }}
            />
          </Beside>
        )}
      </div>
    </AgentMessagesThing.Provider>
  )
}

/*
 * The thread, or what was shared, beside the room: laid out at its width
 * at once, sliding a little in from the right and fading up as the room
 * slides to make way, and back out the way it came — transform and
 * opacity only, so nothing in the room is laid out more than once. Over
 * the room on a narrow window it is simply there. `docs/specs/chat-threads.md`.
 */
function Beside({
  on,
  shutting,
  frame,
  children,
}: {
  on: boolean
  shutting: boolean
  /** The room and the thread together, whose room is measured to say how wide the thread may go. */
  frame: React.RefObject<HTMLDivElement | null>
  children: React.ReactNode
}) {
  const width = useThreadWidth()
  if (!on) return shutting ? null : <>{children}</>
  /* As wide as the reader drags it, while the room beside keeps its line:
     past that the thread would go over the room under the hand. */
  const widest = () => {
    const host = frame.current?.parentElement
    if (!host) return THREAD_MAX
    const pad = getComputedStyle(host)
    return host.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) - ROOM_KEEPS
  }
  return (
    /* The gap is a child and not padding: a box with padding cannot fold
       below its padding, so the pane stopped twenty-four pixels short of
       nothing and the room jumped that much when it went. */
    <div data-thread-shutting={shutting || undefined} className="thread-beside flex shrink-0 overflow-hidden">
      <div aria-hidden className="w-6 shrink-0" />
      <div className="thread-pane relative flex shrink-0">
        {/* On the thread's left edge, half over the gap: the thread grows
            into the room, so a drag left widens it. Double-click puts it
            back to 360. */}
        <Resizer
          side="left"
          label={BAR.threadWidth}
          width={width}
          onChange={(n) => setThreadWidth(Math.min(n, widest()))}
          onReset={() => setThreadWidth(THREAD_W)}
          onGrab={() => threadDragging(true)}
          onDone={() => threadDragging(false)}
          min={THREAD_MIN}
          max={THREAD_MAX}
        />
        {children}
      </div>
    </div>
  )
}
