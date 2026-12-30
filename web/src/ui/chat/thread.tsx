import { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react'
import { MORE } from '../../data/words.js'
import { CHAT as W } from '../../words/chat.js'
import { type AgentInRoom, type PersonInWorkspace } from '@tracker/shared-schema'
import { api, newId } from '../../data/api.js'
import { Icon } from '../glyphs.jsx'
import { useAttach, usePhone } from '../kit.jsx'
/* One pair of these for the whole product. Chat had its own copy of both,
   which is exactly the drift `data/doc.ts` was written to stop — and the copy
   here could not have carried a file if one had arrived. */
import { asDoc } from '../../data/doc.js'
import { type ChatComposerHandle, ChatComposer } from '../ChatComposer.jsx'
import { sharedGif } from '../../data/gifs.js'
import { type Message, hand } from './lines.jsx'
import { MessageRow, editLastIn } from './messageRow.jsx'
import { readThread, knownThread, knownWaiting } from './threadRead.js'
import { markFound } from '../found.js'
import { answerDrawn, inFullView, messageIn, WaitingRow } from './waitingRow.jsx'
import { useThreadReadHere } from './threadReadHere.js'
import { type Typist, TypingLine } from './typing.jsx'
import type { RoomRuns } from './roomRuns.jsx'
import { quoteOf } from './quote.js'
import { ScheduledOverLine, scheduleFrom } from './scheduledRows.jsx'
import { pick, roomThing, settle, unpick } from '../../data/agentMessages.js'
import { AgentField, type TakeDelivery } from './agentField.jsx'
import { WakesOfLine } from './wakes.jsx'
import { type Attached } from '../../data/upload.js'
import { UNDO_MS } from '../UndoToast.jsx'

/**
 * A thread, beside the room rather than instead of it — TRA-102,
 * `docs/specs/chat-threads.md`.
 *
 * The message it hangs off at the head, the replies under a line that
 * counts them, and a line of its own to write on. It owns its replies: the
 * room keeps loading its own top level while this is open, and a socket
 * word for the room is a beat here too.
 */
export function ThreadPane({
  roomId,
  head,
  roomName,
  backSaid = MORE.backToTheChannel,
  meId,
  people,
  projectId,
  beat,
  beside,
  onClose,
  onSent,
  onReact,
  onUnread,
  onPromote,
  made,
  mayDelete,
  onEdit,
  onDelete,
  typists = [],
  working = [],
  runs,
  onTyping,
  onAlso,
  alsoTo,
  atButton = true,
  otherId = null,
}: {
  /** The one other in a conversation of two, who hears every line — an agent at work among them is offered the choice. */
  otherId?: string | null
  roomId: string
  head: Message
  roomName: string
  /** What the head says as the way back, where it is not a room that is under it. */
  backSaid?: string
  meId?: string | undefined
  people: PersonInWorkspace[]
  projectId: string | null
  beat: number
  /** Beside the room, or over it where there is no beside. */
  beside: boolean
  onClose: () => void
  onSent: () => void
  onReact: (m: Message, emoji: string, on: boolean) => void
  /** Unread again from this one. */
  onUnread?: (m: Message) => void
  onPromote?: ((m: Message) => void) | undefined
  made: Record<string, string>
  mayDelete: boolean
  onEdit: (m: Message, body: { type: 'doc'; content: unknown[] }) => void
  onDelete: (m: Message) => void
  /** Who is typing in the room, heard on its socket. */
  typists?: Typist[]
  /** Agents at work in the room. */
  working?: AgentInRoom[]
  /** The room's runs, an agent reached by runner at work. */
  runs?: RoomRuns
  onTyping?: () => void
  /** A reply also said in the room, put up there at once — and taken
      down again if it did not go. */
  onAlso?: { put: (m: Message) => void; drop: (id: string) => void }
  /** What the box under the line names: the room as the column writes it. */
  alsoTo?: string
  /** The @ button: not in a conversation with one other person or agent. */
  atButton?: boolean
}) {
  /* Opened on the last answer — read ahead under the pointer, or last time. */
  const [replies, setReplies] = useState<Message[]>(() => knownThread(head.id) ?? [])
  /* A reply changed or taken back here moves here first; the room's own
     handler sends it and reloads the room. */
  const editHere = (m: Message, body: { type: 'doc'; content: unknown[] }) => {
    setReplies((had) => had.map((x) => (x.id === m.id ? { ...x, body, edited_at: new Date().toISOString() } : x)))
    onEdit(m, body)
  }
  const deleteHere = (m: Message) => {
    setReplies((had) => had.filter((x) => x.id !== m.id))
    onDelete(m)
  }
  const [ready, setReady] = useState(() => knownThread(head.id) !== null)
  /* The questions waiting on the reader in this thread. */
  const [waiting, setWaiting] = useState(() => knownWaiting(head.id))
  const field = useRef<ChatComposerHandle>(null)
  const bottom = useRef<HTMLDivElement | null>(null)
  const attach = useAttach(`room:${roomId}`)

  /*
   * Escape shuts the thread, as the × does — the same rule a task keeps
   * (`TaskDetail.tsx`): anything laid over the page or the palette answers
   * first, and a field keeps what is being typed in it. Except this
   * thread's own line when it is empty — it has the hand from the moment
   * the thread opens, so Escape there is the way out rather than a press
   * that only lets go of the field. A list open under @ or # takes it
   * first. Asked in the capture phase, while what is open is still open.
   */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.querySelector('[data-over],[data-testid="palette-input"],[role="dialog"],[data-mention-list],[data-task-list]')) return
      const it = document.activeElement
      const ownEmptyLine =
        it instanceof HTMLElement &&
        !!it.closest('[data-thread]') &&
        it.isContentEditable &&
        !it.closest('[data-message-editor]') &&
        (it.textContent ?? '').trim() === ''
      if (!ownEmptyLine && it instanceof HTMLElement && (it.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(it.tagName))) return
      if (ownEmptyLine) e.preventDefault()
      requestAnimationFrame(() => onClose())
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [onClose])

  const load = useCallback(async () => {
    const r = { messages: await readThread(roomId, head.id) }
    setReplies((had) => {
      /* The server's, and ours still on their way — a reply sent a moment
         ago that this answer was asked for before. */
      const inFlight = had.filter(
        (m) => !r.messages.some((n) => n.id === m.id) && m.author_id === meId && Date.now() - Date.parse(m.created_at) < 15_000,
      )
      return [...r.messages, ...inFlight].sort((a, b) => a.created_at.localeCompare(b.created_at))
    })
    setWaiting(knownWaiting(head.id))
    setReady(true)
  }, [roomId, head.id, meId])

  /* Another thread starts on what was read of it, or empty. */
  useEffect(() => {
    setReplies(knownThread(head.id) ?? [])
    setReady(knownThread(head.id) !== null)
    setWaiting(knownWaiting(head.id))
  }, [head.id])
  // biome-ignore lint/correctness/useExhaustiveDependencies: beat is the trigger: the thread is read again when the room hears something
  useEffect(() => void load().catch(() => {}), [load, beat])

  // biome-ignore lint/correctness/useExhaustiveDependencies: the newest reply is kept in view when one arrives
  useLayoutEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [replies.length])

  /* Somebody else's last one: an answer of one's own is read as it is sent,
     and is dated by this machine until the server has it. */
  useThreadReadHere(head.id, replies.findLast((m) => m.author_id !== meId)?.created_at ?? null, bottom)

  /* The hand goes to the thread's line, as it goes to a room's on arrival. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: the hand goes to the line of each thread opened
  useEffect(() => {
    if (!matchMedia('(pointer: fine)').matches) return
    field.current?.focus({ preventScroll: true })
  }, [head.id])

  /* Also said in the room — `docs/specs/chat-threads.md`. Off again after
     each reply, as Slack keeps it. */
  const [also, setAlso] = useState(false)
  const alsoNow = useRef(false)
  alsoNow.current = also
  // biome-ignore lint/correctness/useExhaustiveDependencies: another thread starts with the box off
  useEffect(() => setAlso(false), [head.id])
  const delivery = useRef<TakeDelivery | null>(null)
  const { send, unsend } = useSend({
    delivery,
    roomId,
    parentId: head.id,
    people,
    meId,
    attach,
    setMessages: setReplies,
    field,
    also: alsoNow,
    onAlso: {
      put: (m) => {
        setAlso(false)
        onAlso?.put(m)
      },
      drop: (id) => onAlso?.drop(id),
    },
    onSent: () => {
      onSent()
      void load().catch(() => {})
    },
  })

  const phone = usePhone()
  /* Who is writing, in a slot that is always there.
     Under the line; on a phone over it, where it is the air between the
     history and the line, so the line itself stands on the keys. */
  const typing = (wakes: string) => (
    <TypingLine typists={typists} thread={head.id} people={people} meId={meId} working={working} runs={runs} mine={wakes} />
  )
  return (
    <div
      data-thread
      className={`flex min-h-0 min-w-px flex-col ${beside ? 'shrink-0' : 'flex-1'}`}
      /* Beside the room, the width the reader gave it — `threadWidth.ts`. */
      style={beside ? { width: 'var(--thread-w, 360px)' } : undefined}
    >
      {/* Clear of the line above it by what the room's own head stands
          off its bar's edge, sixteen, and drawn on a row as tall as the ×'s
          round so the two share one middle. The words start where the
          messages' faces do; the × keeps the pane's right edge, the edge
          the line to write in ends on. */}
      <div data-thread-head className={`flex h-8 shrink-0 items-center gap-2 pt-4 pb-2 box-content ${beside ? 'pl-3' : ''}`}>
        {beside ? (
          <>
            <span data-thread-title className="text-base font-medium text-ink">
              {W.thread}
            </span>
            <span className="min-w-px truncate text-base text-ink-3">{roomName}</span>
          </>
        ) : (
          /* Over the room, the whole head is the way back: the arrow, the
             word and the room's name are one press, with one ground under
             the pointer — the arrow alone was a sixteen-pixel target beside
             words that looked like they ought to do something and did not.
             Pulled out by its own padding so the arrow stays where it was. */
          <button
            type="button"
            data-testid="close-thread"
            aria-label={backSaid}
            title={backSaid}
            onClick={onClose}
            className="-ml-2 flex h-8 min-w-px items-center gap-2 rounded-full pr-3 pl-2 transition-colors mouse:hover:bg-[var(--hover)]"
          >
            <span className="flex size-6 shrink-0 items-center justify-center text-ink-2">
              <Icon name="chevL" size={16} />
            </span>
            <span data-thread-title className="shrink-0 text-base font-medium text-ink">
              {W.thread}
            </span>
            <span className="min-w-px truncate text-base text-ink-3">{roomName}</span>
          </button>
        )}
        {beside && (
          <button
            data-testid="close-thread"
            aria-label={W.closeThread}
            title={W.closeThread}
            onClick={onClose}
            className="ml-auto flex size-8 shrink-0 items-center justify-center rounded-full transition-colors mouse:hover:bg-[var(--hover)] text-ink-2"
          >
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      <div data-thread-history className="flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto py-2">
        <MessageRow
          m={head}
          sameHand={false}
          meId={meId}
          people={people}
          inThread
          onReact={onReact}
          {...(onUnread ? { onUnread } : {})}
          {...(onPromote ? { onPromote } : {})}
          made={made[head.id]}
          mayDelete={mayDelete}
          projectId={projectId}
          roomId={roomId}
          onEdit={onEdit}
          onDelete={onDelete}
          atButton={atButton}
          onQuote={(q, only) => field.current?.quote(quoteOf(q, roomId, only))}
        />
        {/* How many, on a line across: what is above it is what they
            answer, and what is below is the answers. */}
        <div data-thread-count className="flex items-center gap-3 px-3 py-1 text-ink-3">
          <span className="shrink-0 text-sm">{ready || replies.length ? W.replies(replies.length) : ' '}</span>
          <span className="h-px flex-1 bg-line" />
        </div>
        {replies.map((m, i) => {
          const before = replies[i - 1]
          const sameHand = hand(before) === hand(m) && Date.parse(m.created_at) - Date.parse(before?.created_at ?? '') < 5 * 60_000
          return (
            <MessageRow
              key={m.id}
              m={m}
              sameHand={sameHand}
              meId={meId}
              people={people}
              inThread
              onReact={onReact}
              {...(onUnread ? { onUnread } : {})}
              {...(onPromote ? { onPromote } : {})}
              made={made[m.id]}
              mayDelete={mayDelete}
              projectId={projectId}
              roomId={roomId}
              onEdit={editHere}
              onDelete={deleteHere}
              atButton={atButton}
              onQuote={(q, only) => field.current?.quote(quoteOf(q, roomId, only))}
            />
          )
        })}
        <div ref={bottom} />
      </div>
      <div {...attach.drop}>
        {/* What an agent waits on you for in this thread, over its line. */}
        <WaitingRow
          key={head.id}
          waiting={waiting}
          className="mb-2"
          list={() => bottom.current?.parentElement ?? null}
          onReach={(q) => {
            const list = bottom.current?.parentElement ?? null
            const row = inFullView(list, q.id) ?? messageIn(list, q.id)
            if (!row) return
            if (!inFullView(list, q.id)) row.scrollIntoView({ block: 'center' })
            markFound(row)
          }}
          onAnswer={(q, i) => setReplies((had) => answerDrawn(had, q.id, i, people.find((p) => p.actor_id === meId)?.name))}
          onSettled={load}
        />
        {/* Also said in the room, one message with a field on it — a row
            of its own above the field, where it is read before the reply is
            sent rather than after; always there, so ticking it moves nothing. */}
        <label data-also-in-room className="flex h-6 shrink-0 cursor-pointer items-center gap-2 px-4 pb-2 text-sm text-ink-2 box-content">
          <input
            type="checkbox"
            data-testid="also-in-room"
            checked={also}
            onChange={(e) => setAlso(e.target.checked)}
            className="size-4 shrink-0 cursor-pointer"
            style={{ accentColor: 'var(--accent)' }}
          />
          <span className="min-w-px truncate">{W.alsoSendTo(alsoTo ?? roomName)}</span>
        </label>
        {/* This thread's scheduled replies. */}
        <ScheduledOverLine roomId={roomId} parentId={head.id} projectId={projectId} people={people} meId={meId} />
        {/* Who the line wakes, said in the typing line's slot under it. */}
        <WakesOfLine people={people} meId={meId} two={otherId !== null} place={head.id}>
          {(onNamed, wakes) => (
            <>
              {phone && typing(wakes)}
              <AgentField
                roomId={roomId}
                onNamed={onNamed}
                runs={runs?.runs ?? []}
                otherId={otherId}
                thread={head.id}
                beat={`${beat}|${(runs?.runs ?? []).map((r) => `${r.id}${r.state}${r.handed?.taken ? 1 : 0}`).join()}`}
                takeRef={delivery}
              >
                {(pill, onNames) => (
                  <ChatComposer
                    ref={field}
                    key={head.id}
                    placeholder={W.reply}
                    projectId={projectId}
                    roomId={roomId}
                    people={people.filter((p) => p.actor_id !== meId)}
                    clip={attach.clip}
                    tray={attach.strip}
                    holding={attach.held.length > 0 || attach.uploading}
                    dropping={attach.over}
                    onSend={(doc, text) => void send(doc, text)}
                    onGif={(g, q) => sharedGif(g.slug, q)}
                    onPaste={(data, back) => attach.take(data, back)}
                    {...(onTyping ? { onTyping } : {})}
                    onUnsend={unsend}
                    onEditLast={() => editLastIn(bottom.current?.parentElement, () => field.current?.focus())}
                    onSchedule={scheduleFrom({ roomId, parentId: head.id, attach, field, also: alsoNow })}
                    atButton={atButton}
                    beside={pill}
                    onNames={onNames}
                  />
                )}
              </AgentField>
              {!phone && typing(wakes)}
            </>
          )}
        </WakesOfLine>
      </div>
      {/* Above a phone's tabs, as the room's own line is. */}
      <div aria-hidden className="shrink-0" style={{ height: 'var(--foot)' }} />
    </div>
  )
}

/** Messages this window has put on the screen and the server does not have
    yet, by id: a reply to one waits for it (`useSend`). */
export const sending = new Map<string, Promise<void>>()

/**
 * After the message's own send, when it is still on its way — and at once
 * otherwise. Everything done to a message waits on this: it is on the
 * screen, with its menu, before the server has it, and a task made from
 * one that quickly was refused as a message that does not exist.
 */
export const afterSent = (id: string): Promise<void> => sending.get(id) ?? Promise.resolve()

/**
 * The message goes up, and the request goes out behind it — the room's and
 * a thread's alike.
 *
 * The id is made here so the row drawn now and the row stored there are one
 * row: `load` merges by id, so the real one lands on top of this one instead
 * of beside it.
 */
export function useSend({
  roomId,
  parentId,
  people,
  meId,
  attach,
  setMessages,
  field,
  onSent,
  also,
  onAlso,
  delivery,
}: {
  /** How it reaches an agent at work here, read when it is sent. */
  delivery?: React.RefObject<TakeDelivery | null>
  roomId: string | null
  parentId: string | null
  people: PersonInWorkspace[]
  meId?: string | undefined
  attach: ReturnType<typeof useAttach>
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>
  field: React.RefObject<ChatComposerHandle | null>
  onSent?: () => void
  /** A reply said in the room too, read when it is sent. */
  also?: React.RefObject<boolean>
  onAlso?: { put: (m: Message) => void; drop: (id: string) => void }
}) {
  const last = useRef<{ id: string; at: number; roomId: string; written: Written; held: Attached[]; drawn: Message; also: boolean } | null>(
    null,
  )
  async function send(written: Written, text: string) {
    // Words, or a file, or both: a picture sent with nothing typed is a
    // thing somebody meant to send.
    const gif = written.content.some((n) => (n as { type?: string }).type === 'gif')
    if ((!text && !gif && attach.held.length === 0 && !attach.uploading) || !roomId) return
    const id = newId()
    /* Until it is the server's, a reply to it waits — below. From here,
       because a message held for its file is on its way too. */
    let landed = () => {}
    sending.set(id, new Promise<void>((done) => (landed = done)))
    const waiting = attach.uploading
    const held = attach.spend()
    /* What was written, formatting and mentions and all, with the held
       files after it as attachment nodes — the shape `asDoc` gives them. */
    let doc = { type: 'doc', content: [...written.content, ...asDoc('', held).content] }
    const mine = people.find((p) => p.actor_id === meId)
    const alsoInRoom = Boolean(parentId && also?.current)
    /* The choice made beside the send button, said under the message from
       the moment it is drawn. */
    const chose = delivery?.current?.() ?? null
    if (chose) pick(roomThing(roomId), id, chose)
    const drawn = {
      id,
      conversation_id: roomId,
      author_id: meId ?? '',
      author_name: mine?.name ?? '',
      author_avatar_url: mine?.avatar_url ?? null,
      parent_id: parentId,
      body: doc,
      origin: 'web',
      created_at: new Date().toISOString(),
      edited_at: null,
      ...(alsoInRoom ? { also_in_room: true } : {}),
      ...(waiting ? { uploading: true } : {}),
    } as Message
    setMessages((had) => [...had, drawn].sort((a, b) => a.created_at.localeCompare(b.created_at)))
    last.current = { id, at: Date.now(), roomId, written, held, drawn, also: alsoInRoom }
    /* And in the room at once, when it is said there too. */
    if (alsoInRoom) onAlso?.put(drawn)
    /*
     * Sent while a file was still going up: the words are on the screen at
     * once, and the message leaves when the file is the project's — not
     * without it, which is what Enter did before.
     */
    if (waiting) {
      await attach.ready().catch((e: unknown) => {
        /* Its file never went up: nothing of it is coming, and a reply to
           it waits no longer. */
        sending.delete(id)
        landed()
        throw e
      })
      held.push(...attach.spend())
      doc = { type: 'doc', content: [...written.content, ...asDoc('', held).content] }
      setMessages((had) => had.map((m) => (m.id === id ? ({ ...m, body: doc, uploading: false } as Message) : m)))
    }
    try {
      /*
       * A reply to a message still on its way waits for it.
       *
       * The message is on the screen before the server has it, and so is
       * its Reply — so an answer typed quickly went out first and was
       * refused as "a message from another room": its parent did not exist
       * yet. Taken back out of the thread, which on a slow server was most
       * fast replies.
       */
      if (parentId) await afterSent(parentId)
      await api(`/conversations/${roomId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          id,
          body: doc,
          parent_id: parentId,
          ...(alsoInRoom ? { also_in_room: true } : {}),
          ...(chose ? { agent_delivery: chose.mode } : {}),
        }),
      })
      if (chose) void settle(roomThing(roomId), id)
      onSent?.()
    } catch {
      /*
       * Taken back out, and what was written put back in the line.
       *
       * Not greyed out and not retried: a message that quietly did not send
       * is worse than one that visibly did not, and the draft is the thing
       * somebody actually wants back when the network drops.
       */
      if (last.current?.id === id) last.current = null
      setMessages((had) => had.filter((m) => m.id !== id))
      if (alsoInRoom) onAlso?.drop(id)
      unpick(roomThing(roomId), id)
      field.current?.set(written)
      // And the picture that was on it: the bytes are uploaded already, so
      // this is the strip remembering them rather than another upload.
      attach.restore(held)
    } finally {
      sending.delete(id)
      landed()
    }
  }

  /**
   * The last message sent from this line, back into it — ⌘Z, for as long as
   * a delete's Undo lasts: `docs/specs/message-edit.md`, "Taken back as it
   * is sent". False when there is none, and the key is the line's own.
   */
  function unsend(): boolean {
    const was = last.current
    if (!was || was.roomId !== roomId || Date.now() - was.at > UNDO_MS) return false
    last.current = null
    const drop = () => {
      setMessages((had) => had.filter((m) => m.id !== was.id))
      if (was.also) onAlso?.drop(was.id)
    }
    const back = async () => {
      /* On its way, or held for its file: the server has to have it first. */
      await afterSent(was.id)
      drop()
      field.current?.giveBack(was.written)
      attach.restore(was.held)
      try {
        await api(`/messages/${was.id}/unsend`, { method: 'POST' })
        /* A read of the room under way can have brought it back meanwhile. */
        drop()
        unpick(roomThing(was.roomId), was.id)
      } catch {
        /* Still said: the room shows it again, and the words stay in the line. */
        const put = { ...was.drawn, body: { type: 'doc', content: [...was.written.content, ...asDoc('', was.held).content] } } as Message
        setMessages((had) => [...had.filter((m) => m.id !== was.id), put].sort((a, b) => a.created_at.localeCompare(b.created_at)))
      }
    }
    void back()
    return true
  }
  return { send, unsend }
}

type Written = { type: 'doc'; content: unknown[] }
