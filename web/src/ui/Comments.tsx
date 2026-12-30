import { useEffect, useMemo, useRef, useState } from 'react'
import { dayAndClock } from '../data/said.js'
import { ACTS, SAYS } from '../data/words.js'
import { COMMENTS as W } from '../words/comments.js'
import { SAID } from '../words/said.js'
import type { CommentOnObject } from '@tracker/shared-schema'
import { api, Refused } from '../data/api.js'
import { dropUndo, offerUndo } from '../data/undo.js'
import { asDoc, namedIn, plain, retext, withCard, type Named } from '../data/doc.js'
import { noteOf } from '../data/note.js'
import { anyAgent, wakesOf } from '../data/wakes.js'
import { cutKeys, keysInText, useKeyAsk } from '../data/secrets.js'
import { WakeLine, wakeSaid } from './WakeLine.jsx'
import { KeyLine } from './KeyLine.jsx'
import { DOCS } from '../words/docs.js'
import { Doc } from './Doc.jsx'
import { Fold } from './Fold.jsx'
import { openRun } from '../data/route.js'
import { readAhead } from '../data/runWindow.js'
import { Origin } from './Origin.jsx'
import { Avatar, Composer, GroupLabel, Hairline, Panel, Popover, useNaming, notALogin } from './kit.jsx'
import { Icon } from './glyphs.jsx'
import { Choices } from './Choices.jsx'
import { saidOf, SuggestionRow, type Decision, type Suggestion } from './Suggestion.jsx'
import type { Callable } from './Editor.jsx'
import type { RunRow } from '@tracker/shared-schema'
import { type Thing, pick, readAgentMessagesSoon, settle, unpick, useAgentMessages } from '../data/agentMessages.js'
import { AgentMessagesThing, AgentReceipt, DeliveryPick, QueueStrip, useDelivery } from './agentMessages.jsx'
import { AddReaction, ReactionPills, reactedBy, turned, type Reaction } from './Reactions.jsx'
import { used } from '../data/frequent.js'
import { CHAT } from '../words/chat.js'
import { commentLink } from '../data/commentLinks.js'
import type { Arrived } from './commentArrival.js'

/* From the contract — `shared-schema/src/responses.ts`. */
export type Comment = CommentOnObject

/** What can be done to the comments, on the screen first. */
type Acts = {
  /** `note`: sent as a note, which wakes no agent. */
  add: (body: unknown, parentId: string | null, note?: boolean) => Promise<void>
  edit: (id: string, body: unknown) => Promise<void>
  remove: (id: string) => Promise<void>
  /** Settle a thread on words, or open it again. */
  resolve: (id: string, on: boolean) => Promise<void>
  /** A suggested edit taken, refused or taken back. False when it was not. */
  decide: (id: string, decision: Decision) => Promise<boolean>
  /** An emoji on it, or taken back. */
  react: (c: Comment, emoji: string, on: boolean) => void
  /** An agent's question answered — read the comments again. */
  answered: () => Promise<void>
  /** Kept at the head of its task, or let go. */
  pin: ((c: Comment, on: boolean) => void) | undefined
  /** Who is pressing, said beside an answer before the server says it. */
  meName: string
}

/**
 * Threads on words in a document:
 * where their words are, and which have lost them.
 */
export type OnWordsThreads = {
  /** Scroll to a thread's words and open it there. */
  show: (id: string) => void
  /** Threads whose words are in the document no longer, as the page sees it now. */
  gone: ReadonlySet<string>
}

/**
 * What was said about something, and the three things a person does with it.
 *
 * It was written three times — once on a task, once on an announcement, once
 * on a document — at three different sizes, each with its own copy of the
 * author line and the "via AI agent" mark. Three copies of one row is three
 * chances for one of them to stop matching the others, and it showed: only
 * one of them ever got an avatar, and none of them could be edited or taken
 * back.
 *
 * **Saying it is not the same as writing a document.** A comment is a line.
 * So editing one happens in place, in a field the same size and in the same
 * position as the text it replaces — nothing moves when it opens — and it is
 * Enter to keep, Escape to leave it alone. A dialog for one sentence is a
 * form in front of the work.
 *
 * **An edit says so.** A sentence that can be rewritten with nothing to show
 * for it is a thread nobody can rely on; a thread where every change is
 * announced in the feed is a thread people stop editing typos in. A quiet
 * word beside the date is the whole of the middle answer.
 *
 * **What is not words survives the edit.** A body can carry a picture, and
 * rebuilding it from the line alone would drop the screenshot somebody sent
 * — deleted by the person fixing a typo, with nothing saying it had gone.
 */
/**
 * What was said about a task, a document or an announcement, under it — one
 * block, the document's: a quiet grey label, and the comments with their
 * line to write on.
 *
 * A document and an announcement drew it their own way — a small grey label
 * over an indented "Nothing said yet." — so the same conversation looked
 * like three features. `docs/specs/comments.md`.
 */
export function Discussion({ title, pinned = [], ...rest }: Parameters<typeof Comments>[0] & { title: string; pinned?: Comment[] }) {
  return (
    <section data-discussion className="flex shrink-0 flex-col gap-2 pb-2">
      {/* The document's label, quiet and grey, rather than a heading the
          size of the task's own sections: what was said under a thing is
          read after it, not announced. No "Nothing said yet." under it —
          the line to write on is right there and says it better. */}
      <GroupLabel>{title}</GroupLabel>
      {/* What somebody kept at the head: the decision, or where an agent got
          to, whole, and not looked for among everything since. */}
      {pinned.map((c) => (
        <div key={c.id} data-pinned-comment={c.id} className="flex gap-3 rounded-[var(--r-card)] bg-[var(--panel)] px-4 py-3">
          <Icon name="pin" size={16} className="mt-1 shrink-0 text-ink-3" />
          <div className="flex min-w-px flex-1 flex-col gap-1">
            <span className="flex h-6 items-center gap-2 text-sm text-ink-3">
              <span className="truncate font-medium text-ink">{c.author_name}</span>
              <span className="shrink-0">{dayAndClock(c.created_at)}</span>
              {rest.onPin && (
                <button
                  type="button"
                  data-testid="unpin-comment"
                  onClick={() => rest.onPin?.(c, false)}
                  className="ml-auto shrink-0 text-sm text-ink-2 mouse:hover:text-ink"
                >
                  {DOCS.unpin}
                </button>
              )}
            </span>
            <Doc body={c.body} />
          </div>
        </div>
      ))}
      <Comments {...rest} />
    </section>
  )
}

export function Comments({
  comments,
  meId,
  canWrite,
  canEditAny,
  canApprove = false,
  canDecide = false,
  projectId,
  post,
  onChanged,
  label = W.addAComment,
  people,
  only,
  words,
  agents,
  address,
  arrived = null,
  onPin,
}: {
  /** Keeps a comment at the head of a task, or lets it go — only where that is offered. */
  onPin?: (c: Comment, on: boolean) => void
  /** A task's runs and its list of what was written to its agents. */
  agents?: { thing: Thing; runs: readonly RunRow[] }
  comments: Comment[]
  meId: string
  /** `approval.answer` on the project. */
  canApprove?: boolean
  /** Whether what is suggested in the document is this person's to accept: they may edit it. */
  canDecide?: boolean
  /** `content.create` here: whether there is anything to write with. */
  canWrite: boolean
  /** `content.edit.said`: whether somebody else's words are yours to change. */
  canEditAny: boolean
  /** Where a file put on a line becomes a row — `docs/specs/rich-text.md`. */
  projectId: string
  /** Where a new one goes, e.g. `/tasks/:id/comments`. */
  post: string
  onChanged: () => Promise<void> | void
  label?: string
  /** Who `@` offers — the people of the thing's project. None, no `@`.
      `docs/specs/task-mentions.md`. */
  people?: readonly Callable[]
  /** One thread and nothing else — a thread's card beside its words. */
  only?: string
  /** Threads on words, on a written document. */
  words?: OnWordsThreads
  /** The address of the thing these are on, for a link to one of them.
      None on a board's page, which has one
      address for everything on it. */
  address?: () => string
  /** The comment a link opened at: its thread and its words are drawn open. */
  arrived?: Arrived | null
}) {
  const [note, setNote] = useState('')
  /* Settled or opened here, before the server has said so. */
  const [settling, setSettling] = useState<Map<string, boolean>>(new Map())
  /*
   * What this screen has done that the server has not said back yet: new
   * comments, rewritten ones and deleted ones, drawn at once. Each write
   * waited for the server and then for the whole task to be read again —
   * two trips in a row — before anything moved. The overlay goes when the
   * read that follows the write comes back.
   */
  /* Suggested edits decided here, before the server has said so. */
  const [decided, setDecided] = useState<Map<string, Suggestion>>(new Map())
  const [added, setAdded] = useState<Comment[]>([])
  const [rewritten, setRewritten] = useState<Map<string, unknown>>(new Map())
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  /*
   * Emoji put on or taken off here, before the server has said so — and
   * one comment's presses sent one after another, in the order they were
   * made, as the room sends a message's (`useRoomTools.tsx`): taken back
   * and given again quickly, the two raced and the last press could lose.
   */
  const [reacted, setReacted] = useState<Map<string, Reaction[]>>(new Map())
  const reacting = useRef(new Map<string, Promise<unknown>>())
  /* The same for a thread settled and opened again: sent together, the
     second overtook the first now and then, and the thread stayed as the
     press before last left it. */
  const resolving = useRef(new Map<string, Promise<unknown>>())
  const me = comments.find((c) => c.author_id === meId)
  /* An agent at work on the task: the choice beside the send button, and
     what waits for its next run over the field. */
  const thing = agents?.thing ?? null
  const d = useDelivery(agents?.runs ?? [], { unless: true })
  /* The runs a pause ended, while it stands: what waits on them is sent when it continues. */
  const pausedRuns = useMemo(() => new Set((agents?.runs ?? []).filter((r) => r.paused).map((r) => r.id)), [agents?.runs])
  const told = useAgentMessages(thing, true)
  const busy =
    (agents?.runs ?? []).some((r) => r.state === 'running' || r.state === 'queued' || r.paused) ||
    told.rows.some((r) => r.state === 'waiting' || r.state === 'handed') ||
    told.picked.size > 0
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again when what was said or the runs change
  useEffect(() => {
    if (thing && busy) readAgentMessagesSoon(thing)
  }, [comments, agents?.runs])
  const acts: Acts = {
    pin: onPin,
    async answered() {
      await onChanged()
    },
    react(c, emoji, on) {
      if (on) used(emoji)
      setReacted((had) => new Map(had).set(c.id, turned(had.get(c.id) ?? c.reactions ?? [], emoji, meId, on)))
      const last = (reacting.current.get(c.id) ?? Promise.resolve())
        .then(() => api(`/comments/${c.id}/reactions/${encodeURIComponent(emoji)}`, { method: on ? 'PUT' : 'DELETE' }))
        .catch(() => {})
      reacting.current.set(c.id, last)
      /* Only the last press reads again; when its read is in, the screen's
         guess gives way to what the server says. */
      void last
        .then(() => (reacting.current.get(c.id) === last ? onChanged() : undefined))
        .finally(() => {
          if (reacting.current.get(c.id) !== last) return
          reacting.current.delete(c.id)
          setReacted((had) => {
            const next = new Map(had)
            next.delete(c.id)
            return next
          })
        })
    },
    meName: me?.author_name ?? W.you,
    async add(body, parentId, note = false) {
      const temp = {
        id: `pending:${Date.now()}`,
        author_id: meId,
        author_name: me?.author_name ?? W.you,
        author_avatar_url: me?.author_avatar_url ?? null,
        body,
        parent_id: parentId,
        created_at: new Date().toISOString(),
        edited_at: null,
        ...(note ? { note: true } : {}),
      } as Comment
      /* The choice made beside the send button, said under the comment from
         the moment it is drawn — none for a note, which reaches no agent. */
      const picked = d.take()
      const mode = note ? null : picked
      if (thing && mode) pick(thing, temp.id, { mode, names: d.names })
      setAdded((had) => [...had, temp])
      try {
        await api(post, {
          method: 'POST',
          body: JSON.stringify({
            body,
            ...(parentId ? { parent_id: parentId } : {}),
            ...(mode ? { agent_delivery: mode } : {}),
            ...(note ? { note: true } : {}),
          }),
        })
        if (thing && mode) await settle(thing, temp.id)
        await onChanged()
      } catch (e) {
        if (thing) unpick(thing, temp.id)
        throw e
      } finally {
        setAdded((had) => had.filter((c) => c.id !== temp.id))
      }
    },
    async edit(id, body) {
      setRewritten((had) => new Map(had).set(id, body))
      try {
        await api(`/comments/${id}`, { method: 'PATCH', body: JSON.stringify({ body }) })
        await onChanged()
      } finally {
        setRewritten((had) => {
          const next = new Map(had)
          next.delete(id)
          return next
        })
      }
    },
    async resolve(id, on) {
      setSettling((had) => new Map(had).set(id, on))
      const mine = (resolving.current.get(id) ?? Promise.resolve())
        .catch(() => {})
        .then(() => api(`/comments/${id}/resolved`, { method: 'PUT', body: JSON.stringify({ resolved: on }) }))
      resolving.current.set(id, mine)
      const last = () => resolving.current.get(id) === mine
      try {
        await mine
        if (last()) await onChanged()
      } finally {
        /* A press since has its own say on the screen, until its answer. */
        if (last()) {
          resolving.current.delete(id)
          setSettling((had) => {
            const next = new Map(had)
            next.delete(id)
            return next
          })
        }
      }
    },
    async decide(id, decision) {
      const had = comments.find((c) => c.id === id)?.suggestion
      if (!had || had.state !== 'open') return true
      const state = decision === 'accept' ? 'accepted' : decision === 'decline' ? 'declined' : 'withdrawn'
      const by = me?.author_name ?? W.you
      setDecided((was) =>
        new Map(was).set(id, { ...had, state, decided_by: meId, decided_by_name: by, decided_at: new Date().toISOString() }),
      )
      let took = true
      try {
        await api(`/comments/${id}/suggestion`, { method: 'PUT', body: JSON.stringify({ decision }) })
      } catch (e) {
        /* Somebody was first, or the words have changed: what stands is said in its place. */
        const stands = e instanceof Refused ? (e.said as { suggestion?: Suggestion | null } | undefined)?.suggestion : null
        if (stands) setDecided((was) => new Map(was).set(id, stands))
        else took = false
      }
      try {
        await onChanged()
      } catch {
        // Read again by the next change; what was pressed is known already.
      } finally {
        setDecided((was) => {
          const next = new Map(was)
          next.delete(id)
          return next
        })
      }
      return took
    },
    async remove(id) {
      setHidden((had) => new Set(had).add(id))
      const shown = () =>
        setHidden((had) => {
          const next = new Set(had)
          next.delete(id)
          return next
        })
      const deleting = api(`/comments/${id}`, { method: 'DELETE' })
      /* Offered back at once, in the shell's toast and on ⌘Z — the press
         that deleted it was a moment ago, and the thread is where it was
         read. */
      offerUndo(
        W.deleted,
        deleting,
        () => api(`/comments/${id}/restore`, { method: 'POST' }),
        async () => {
          await onChanged()
          shown()
        },
      )
      try {
        await deleting
        await onChanged()
      } catch {
        // Refused: it is put back, because it is still there.
        dropUndo()
        shown()
      }
    },
  }
  comments = [
    ...comments
      .filter((c) => !hidden.has(c.id))
      .map((c) =>
        rewritten.has(c.id)
          ? { ...c, body: rewritten.get(c.id) as Comment['body'], edited_at: c.edited_at ?? new Date().toISOString() }
          : c,
      )
      .map((c) => (decided.has(c.id) ? { ...c, suggestion: decided.get(c.id) } : c))
      .map((c) => (reacted.has(c.id) ? { ...c, reactions: reacted.get(c.id) } : c))
      .map((c) =>
        settling.has(c.id)
          ? {
              ...c,
              resolved_at: settling.get(c.id) ? (c.resolved_at ?? new Date().toISOString()) : null,
              resolved_by_name: settling.get(c.id) ? (c.resolved_by_name ?? me?.author_name ?? W.you) : null,
            }
          : c,
      ),
    ...added,
  ]

  /*
   * Threads: a comment and the answers to it, in one card.
   *
   * Comments were one flat column, so an answer to the third remark stood
   * under the eighth with nothing saying which it answered. A reply names
   * the comment it answers, one level deep — `docs/specs/comments.md` — and
   * the answers stand under it with a line to add another. A reply whose
   * comment was taken away stands as a thread of its own rather than
   * vanishing with it.
   */
  const ids = new Set(comments.map((c) => c.id))
  /* The last thing said is what is being read: it is never folded. */
  const newest = comments.reduce<Comment | null>((n, c) => (!n || Date.parse(c.created_at) >= Date.parse(n.created_at) ? c : n), null)?.id
  const tops = comments.filter((c) => !c.parent_id || !ids.has(c.parent_id))
  const answers = new Map<string, Comment[]>()
  for (const c of comments) {
    if (c.parent_id && ids.has(c.parent_id)) answers.set(c.parent_id, [...(answers.get(c.parent_id) ?? []), c])
  }

  return (
    <AgentMessagesThing.Provider value={thing}>
      <div className="flex flex-col gap-3">
        {/*
        The line to write on above what was said, and the newest thread
        under it: at the foot, under every thread and its own reply line, it
        read as one more reply, and what was just said landed out of sight
        below the rest. `docs/specs/comments.md`.
      */}
        {canWrite && !only && thing && (
          <QueueStrip thing={thing} paused={pausedRuns} onEdit={(r) => r.comment_id && editComment(r.comment_id)} />
        )}
        {canWrite && !only && (
          <Composer
            testId="new-comment"
            placeholder={label}
            value={note}
            onChange={setNote}
            /* Where a file put on this line becomes a row —
             `docs/specs/rich-text.md`. */
            projectId={projectId}
            {...(people ? { people } : {})}
            {...wakeUnder(people, meId, note)}
            beside={<DeliveryPick d={d} />}
            onSend={(text, attached, named, card) => {
              /* `/note` first: a note, which wakes no agent. Nothing after it is nothing to send. */
              const n = noteOf(text.trim())
              if (n.note && !n.text && !attached.length) return
              setNote('')
              void acts.add(withCard(asDoc(n.text, attached, named), card), null, n.note).catch(() => setNote(text))
            }}
          />
        )}
        {[...tops]
          .reverse()
          .filter((top) => !only || top.id === only)
          .map((top) => (
            <Thread
              key={top.id}
              top={top}
              {...(words ? { words } : {})}
              open={Boolean(only)}
              {...(newest ? { newest } : {})}
              answers={answers.get(top.id) ?? []}
              meId={meId}
              canWrite={canWrite}
              canEditAny={canEditAny}
              canApprove={canApprove}
              canDecide={canDecide}
              projectId={projectId}
              acts={acts}
              {...(people ? { people } : {})}
              {...(address ? { address } : {})}
              arrived={arrived}
              pill={<DeliveryPick d={d} />}
            />
          ))}
      </div>
    </AgentMessagesThing.Provider>
  )
}

function Thread({
  top,
  answers,
  meId,
  canWrite,
  canEditAny,
  canApprove = false,
  canDecide = false,
  projectId,
  acts,
  people,
  words,
  open = false,
  newest,
  pill,
  address,
  arrived,
}: {
  /** How a reply reaches an agent at work on the task. */
  pill?: React.ReactNode
  canApprove?: boolean
  canDecide?: boolean
  top: Comment
  /** Threads on words: where they are. */
  words?: OnWordsThreads
  /** Drawn open whatever it is — the card beside its words. */
  open?: boolean
  /** The last comment said here, which is not folded. */
  newest?: string
  answers: Comment[]
  meId: string
  canWrite: boolean
  canEditAny: boolean
  projectId: string
  acts: Acts
  people?: readonly Callable[]
  address?: () => string
  arrived: Arrived | null
}) {
  const [reply, setReply] = useState('')
  const [unfolded, setUnfolded] = useState(false)
  /* A link to something said in it opens it, once per arrival: folded again
     by hand, it stays folded. */
  const came = arrived && (arrived.id === top.id || answers.some((a) => a.id === arrived.id)) ? arrived.n : 0
  const [cameTo, setCameTo] = useState(0)
  if (came !== cameTo) {
    setCameTo(came)
    if (came) setUnfolded(true)
  }
  const cameFor = (id: string) => (arrived?.id === id ? arrived.n : 0)
  const quote = top.quote ?? null
  const resolved = Boolean(quote && top.resolved_at)
  const suggestion = top.suggestion ?? null
  const undecided = suggestion?.state === 'open'
  const gone = Boolean(quote && (words ? words.gone.has(top.id) : top.on_deleted_text))
  /*
   * Settled: one line — the words it was on, Resolved, and by whom — that
   * opens the thread again when pressed. Put away, not taken away.
   */
  if (resolved && !open && !unfolded) {
    return (
      <button
        type="button"
        data-thread={top.id}
        data-resolved
        onClick={() => setUnfolded(true)}
        className="flex h-10 w-full items-center gap-2 px-4 text-left text-sm text-ink-3 mouse:hover:text-ink-2"
        style={{ borderRadius: 'var(--r-card)', boxShadow: 'inset 0 0 0 1px var(--line)' }}
      >
        <Icon name="check" size={14} />
        <span className="shrink-0">
          {suggestion ? saidOf(suggestion) : top.resolved_by_name ? W.resolvedBy(top.resolved_by_name) : W.resolved}
        </span>
        <span className="min-w-px truncate">“{quote}”</span>
      </button>
    )
  }
  return (
    <Panel>
      <div data-thread={top.id} className="contents">
        {quote && (
          <div data-thread-words className="flex min-h-10 items-center gap-2 px-4 pt-3">
            <button
              type="button"
              disabled={gone || !words}
              title={W.showWords}
              onClick={() => words?.show(top.id)}
              className="min-w-px flex-1 truncate border-l-2 pl-2 text-left text-sm text-ink-2"
              style={{ borderColor: gone ? 'var(--line-strong)' : 'var(--comment-line)' }}
            >
              {gone && <span className="mr-2 text-ink-3">{W.onDeletedText}</span>}
              <span style={gone ? { textDecoration: 'line-through' } : undefined}>{quote}</span>
            </button>
            {/* An open suggestion is accepted or declined, not resolved. */}
            {!top.id.startsWith('pending:') && canWrite && !undecided && (
              <button
                type="button"
                data-testid={resolved ? 'reopen-thread' : 'resolve-thread'}
                onClick={() => {
                  setUnfolded(false)
                  void acts.resolve(top.id, !resolved).catch(() => {})
                }}
                className="flex h-7 shrink-0 items-center gap-1 px-2 text-sm text-ink-2 mouse:hover:bg-[var(--hover)] mouse:hover:text-ink"
                style={{ borderRadius: 'var(--r-row)' }}
              >
                {!resolved && <Icon name="check" size={14} />}
                {resolved ? W.reopen : W.resolve}
              </button>
            )}
          </div>
        )}
        <Said
          comment={top}
          whole={open || top.id === newest}
          mine={top.author_id === meId}
          meId={meId}
          canEditAny={canEditAny}
          canAnswer={canWrite && !top.id.startsWith('pending:')}
          canApprove={canApprove}
          acts={acts}
          people={people}
          address={address}
          came={cameFor(top.id)}
        />
        {suggestion && (
          <SuggestionRow
            suggestion={suggestion}
            mine={top.author_id === meId}
            canDecide={canDecide}
            onDecide={(d) => acts.decide(top.id, d)}
          />
        )}
        {answers.map((a) => (
          <div key={a.id} className="contents">
            <Hairline inset={14} />
            <Said
              comment={a}
              whole={open || a.id === newest}
              mine={a.author_id === meId}
              meId={meId}
              canEditAny={canEditAny}
              acts={acts}
              people={people}
              address={address}
              came={cameFor(a.id)}
            />
          </div>
        ))}
        {/* Not under a comment still on its way: an answer needs the id the
            server gives it, and one sent too soon was refused in silence. */}
        {canWrite && !top.id.startsWith('pending:') && (
          <>
            <Hairline inset={0} />
            <div className="px-3 py-2">
              <Composer
                testId="reply-comment"
                placeholder={W.leaveAReply}
                value={reply}
                onChange={setReply}
                projectId={projectId}
                {...(people ? { people } : {})}
                {...wakeUnder(people, meId, reply)}
                beside={pill}
                onSend={(text, attached, named, card) => {
                  const n = noteOf(text.trim())
                  if (n.note && !n.text && !attached.length) return
                  setReply('')
                  void acts.add(withCard(asDoc(n.text, attached, named), card), top.id, n.note).catch(() => setReply(text))
                }}
              />
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}

/**
 * Under a comment's field, who sending it wakes.
 * Only where an agent could be named: a project with none keeps its field
 * as it was, with no slot under it.
 */
function wakeUnder(people: readonly Callable[] | undefined, meId: string, value: string) {
  if (!people || !anyAgent(people, meId)) return {}
  const note = noteOf(value.trim()).note
  return {
    under: (named: readonly string[]) => <WakeLine said={wakeSaid(wakesOf(named, people, { me: meId, note }))} className="px-4" />,
  }
}

/* Edit, asked of a comment on the screen by its own element. */
const EDIT_COMMENT = 'tracker:edit-comment'
function editComment(id: string): void {
  const el = document.querySelector(`[data-comment-id="${CSS.escape(id)}"]`)
  el?.dispatchEvent(new CustomEvent(EDIT_COMMENT))
  el?.scrollIntoView({ block: 'nearest' })
}

function Said({
  comment,
  whole,
  mine,
  meId,
  canEditAny,
  canAnswer = false,
  canApprove = false,
  acts,
  people,
  address,
  came,
}: {
  comment: Comment
  /** Drawn whole however long it is. */
  whole: boolean
  mine: boolean
  meId: string
  canEditAny: boolean
  /** Whether an agent's question here is this person's to answer. */
  canAnswer?: boolean
  /** `approval.answer` on the project: whoever runs it answers any agent's approval. */
  canApprove?: boolean
  acts: Acts
  people?: readonly Callable[] | undefined
  address?: (() => string) | undefined
  /** Which arrival opened at it, or none. */
  came: number
}) {
  const [editing, setEditing] = useState<string | null>(null)
  /* Said for a moment beside the actions once its link is copied. */
  const [copied, setCopied] = useState<string | null>(null)
  /* Drawn whole, it stays so while it is on the screen: the next comment
     arriving must not shut the one being read. */
  const [stays] = useState(whole)
  /* Who @ named while editing, beside who the comment already named —
     `docs/specs/task-mentions.md`. */
  const [picked, setPicked] = useState<Named[]>([])
  const call = useNaming(
    editing ?? '',
    (v) => setEditing(v),
    editing === null ? [] : (people ?? []),
    (n) => setPicked((had) => [...had, n]),
  )
  /* What is not words, while editing — each can be taken out, and the edit
     keeps what is left. */
  const [extras, setExtras] = useState<unknown[]>([])
  /* Escape has to stop the blur that follows it from keeping what it just
     threw away. Held in a ref because the blur arrives in the same tick. */
  const dropped = useRef(false)
  const may = (mine || canEditAny) && !comment.id.startsWith('pending:')
  /* Anybody who can read it reacts to it — the chat's rule, and the
     server's policy says so. Not to one still on its way: it has no id. */
  const mayReact = !comment.id.startsWith('pending:')
  /* And anybody who can read it copies its link: that changes nothing. */
  const linked = comment.id.startsWith('pending:') ? undefined : address
  const reactions = comment.reactions ?? []
  const react = (e: string) => acts.react(comment, e, !reactions.find((r) => r.emoji === e)?.actors.includes(meId))
  /* Who put it there: the server's names, then the project's people, for
     the one this screen has just added. */
  const named = (r: Reaction) =>
    reactedBy(r.actors, meId, (id, at) => r.names?.[at] || people?.find((p) => p.actor_id === id)?.name || CHAT.someone)
  /* Edit in the list of what waits for an agent opens it here. */
  const row = useRef<HTMLDivElement>(null)
  const openRef = useRef(open)
  openRef.current = open
  useEffect(() => {
    const el = row.current
    if (!el || !mine) return
    const ask = () => openRef.current()
    el.addEventListener(EDIT_COMMENT, ask)
    return () => el.removeEventListener(EDIT_COMMENT, ask)
  }, [mine])

  /* A key put into it is asked about before it is kept; one it already held
     is not. */
  const ask = useKeyAsk()
  const editField = useRef<HTMLInputElement>(null)

  function open() {
    ask.fresh(keysInText(plain(comment.body)))
    setPicked([])
    setExtras(kept(comment.body))
    setEditing(plain(comment.body))
  }

  async function keep(text: string) {
    if (!ask.may(keysInText(text))) return
    setEditing(null)
    const said = text.trim()
    const before = kept(comment.body)
    if (said === plain(comment.body).trim() && extras.length === before.length && picked.length === 0) return
    // What is not words is kept unless it was taken out here: the picture
    // sent with it is not the person's typo — `docs/specs/rich-text.md`.
    /* And the names in its words, wherever the edit left their words alone. */
    await acts.edit(comment.id, retext({ type: 'doc', content: extras }, said, [...namedIn(comment.body), ...picked])).catch(() => {})
  }

  return (
    <div ref={row} data-comment data-comment-id={comment.id} className="group flex gap-3 px-4 py-3">
      <Avatar
        name={comment.author_name}
        {...(comment.author_id ? { id: comment.author_id } : {})}
        url={comment.author_avatar_url}
        size={24}
      />
      <div className="flex min-w-px flex-1 flex-col gap-1">
        <div className="flex items-baseline gap-2 text-sm">
          <span className="text-ink">{comment.author_name}</span>
          {/* A person must be able to tell their own words from the ones
              their tool wrote for them. */}
          <Origin origin={comment.origin} authorId={comment.author_id} />
          {/* Brought from Linear, under the name Linear gave: said, so a
              colleague's face is not taken for their saying it here. */}
          {comment.origin === 'import' && <span className="text-ink-3">{SAID.imported}</span>}
          <span className="text-ink-3">{dayAndClock(comment.created_at)}</span>
          {/* What it rests on: the run it was written in, in its window. */}
          {comment.run_id && (
            <button
              type="button"
              data-testid="comment-run"
              aria-haspopup="dialog"
              onPointerEnter={() => readAhead(comment.run_id!)}
              onPointerDown={() => readAhead(comment.run_id!)}
              onClick={() => openRun(comment.run_id!)}
              className="shrink-0 text-ink-2 mouse:hover:text-ink"
            >
              {W.viewRun}
            </button>
          )}
          {comment.edited_at && (
            <span data-edited className="text-ink-3">
              {W.edited}
            </span>
          )}
          {/* Copied with its task: still its author's words, said on the
              original — named to whoever can read it. */}
          {comment.copied && (
            <span data-comment-copied className="truncate text-ink-3">
              {comment.copied_from ? W.copiedFrom(comment.copied_from) : W.copied}
            </span>
          )}
          {/* A note: said quietly, for whoever wonders why the agent did not answer. */}
          {comment.note && (
            <span data-comment-note className="truncate text-ink-3">
              {W.note}
            </span>
          )}
          {/*
            Its link, edit and delete behind a menu, not words on the line: they
            were the loudest thing on every comment, in red, for the two
            things done to one least often. Under the pointer on a desk;
            always there on a touch screen, where there is no pointer to
            bring it.
          */}
          {(may || mayReact) && (
            <span className="relative ml-auto flex shrink-0 opacity-0 transition-opacity on-group-hover:opacity-100 group-focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 has-[[role=status]]:opacity-100 [@media(hover:none)]:opacity-100">
              {/* Over the end of the line rather than in it: in a card beside
                  a document's words, or on a phone, there is no room for it
                  and the line would break in two and back. */}
              {copied && (
                <span
                  role="status"
                  className="absolute top-0 right-full flex h-7 items-center pr-2 pl-6 whitespace-nowrap text-ink-2"
                  style={{ background: 'linear-gradient(to right, transparent, var(--panel) 16px)' }}
                >
                  {copied}
                </span>
              )}
              {/* The face first, as on a message's card. */}
              {mayReact && <AddReaction testId="comment-add-reaction" small={false} onPick={react} />}
              {(may || linked || acts.pin) && (
                <Popover
                  shape="bare"
                  width={240}
                  align="right"
                  sheet={false}
                  testId="comment-menu"
                  said={W.more}
                  label={
                    <span data-control className="flex size-7 items-center justify-center rounded-full text-ink-2">
                      <Icon name="ellipsis" size={14} />
                    </span>
                  }
                >
                  {(close) => (
                    <div data-menu className="py-1">
                      {/* A message's own row, words and all. */}
                      {linked && (
                        <button
                          data-row
                          data-testid="copy-comment-link"
                          onClick={() => {
                            close()
                            void navigator.clipboard
                              .writeText(commentLink(linked(), comment.id))
                              .then(() => setCopied(CHAT.linkCopied))
                              .catch(() => setCopied(CHAT.couldNotCopy))
                              .finally(() => setTimeout(() => setCopied(null), 1800))
                          }}
                          className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
                          style={{ height: 'var(--row-h)' }}
                        >
                          <Icon name="link" size={16} className="text-ink-2" />
                          {CHAT.copyMessageLink}
                        </button>
                      )}
                      {acts.pin && mayReact && (
                        <button
                          data-row
                          data-testid="pin-comment"
                          onClick={() => {
                            close()
                            acts.pin?.(comment, !comment.pinned_at)
                          }}
                          className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
                          style={{ height: 'var(--row-h)' }}
                        >
                          <Icon name="pin" size={16} className="text-ink-2" />
                          {comment.pinned_at ? DOCS.unpin : DOCS.pinToTop}
                        </button>
                      )}
                      {/* A copied comment keeps the words said on the original, for everybody. */}
                      {may && !comment.copied && !comment.suggestion && (
                        <button
                          data-row
                          data-testid="edit-comment"
                          onClick={() => {
                            close()
                            open()
                          }}
                          className="flex w-full items-center gap-3 px-3 text-left text-base text-ink"
                          style={{ height: 'var(--row-h)' }}
                        >
                          <Icon name="compose" size={16} className="text-ink-2" />
                          {ACTS.edit}
                        </button>
                      )}
                      {/* Not asked about: Undo follows it, in the toast and
                        on ⌘Z. */}
                      {may && (
                        <button
                          data-row
                          data-testid="delete-comment"
                          onClick={() => {
                            close()
                            void acts.remove(comment.id)
                          }}
                          className="flex w-full items-center gap-3 px-3 text-left text-base text-danger"
                          style={{ height: 'var(--row-h)' }}
                        >
                          <Icon name="trash" size={16} />
                          {ACTS.delete}
                        </button>
                      )}
                    </div>
                  )}
                </Popover>
              )}
            </span>
          )}
        </div>

        {editing === null ? (
          /* Drawn rather than flattened: a comment is written as one line, but
             one written by a tool or pasted from somewhere can carry
             structure, and `plain()` threw it away silently. */
          <>
            <Fold id={comment.id} whole={whole || stays} came={came}>
              <Doc body={comment.body} />
            </Fold>
            {/* Each emoji once, the chat's pills. */}
            <ReactionPills
              reactions={reactions}
              meId={meId}
              named={named}
              onReact={(e, on) => acts.react(comment, e, on)}
              add={mayReact ? <AddReaction testId="comment-add-reaction-more" small onPick={react} /> : null}
            />
            {/* Written to an agent at work: how far it got. */}
            <AgentReceipt id={comment.id} />
            {/* An agent's question: its choices, or the answer. */}
            {comment.choices && comment.choices.length > 0 && (
              <div data-question={comment.id} className="pt-1">
                <Choices
                  id={comment.id}
                  choices={comment.choices}
                  answer={comment.answer}
                  answerText={comment.answer_text}
                  canAnswerText={comment.can_answer_text}
                  answeredBy={comment.answered_by_name}
                  /* An approval is its agent's connector's or the project's
                     runners' to answer. */
                  canAnswer={comment.approval ? canAnswer && (canApprove || comment.approval.mine) : canAnswer}
                  onAnswered={acts.answered}
                  meName={acts.meName}
                  approval={comment.approval}
                  closedWhy={comment.closed_why}
                  closedMerged={comment.closed_merged}
                  closedBy={comment.closed_by_name}
                />
              </div>
            )}
          </>
        ) : (
          <>
            {/*
              It has to look like a field.
              
              The first version replaced the text with a bare transparent
              input in the same place, which is the right *position* and no
              signal at all: press edit and nothing changes but the caret.
              The ground is the one every other field in the product has, and
              the line height matches the paragraph it replaces so the row
              does not change height as it opens.
            */}
            <span className="relative flex flex-col">
              {call.list}
              <input
                {...notALogin}
                ref={editField}
                data-testid="edit-comment-field"
                autoFocus
                className="w-full rounded-[var(--r-row)] px-2 text-base leading-[1.5] outline-none bg-track text-ink"
                style={{
                  letterSpacing: 'var(--track-body)',
                }}
                value={editing}
                onChange={(e) => setEditing(e.target.value)}
                onKeyDown={(e) => {
                  if (call.key(e)) return
                  if (e.key === 'Enter') {
                    void keep(e.currentTarget.value)
                  } else if (e.key === 'Escape') {
                    dropped.current = true
                    setEditing(null)
                  }
                }}
                // Kept on the way out, the same as the task's title: leaving a
                // field is not a way of throwing away what was typed in it.
                onBlur={(e) => {
                  if (dropped.current) {
                    dropped.current = false
                    return
                  }
                  void keep(e.currentTarget.value)
                }}
              />
            </span>
            {/* Said once, quietly, and directly under the field it is about.
                Enter and Escape are invisible otherwise, and a control whose
                two exits are both guesses is one people leave by clicking
                away and hoping. */}
            {ask.up(() => keysInText(editing)) ? (
              <KeyLine
                className="px-2"
                onRemove={() => {
                  const el = editField.current
                  const left = cutKeys(editing, el?.selectionStart ?? editing.length, ask.allowed())
                  ask.down()
                  setEditing(left.text)
                  requestAnimationFrame(() => {
                    el?.focus()
                    el?.setSelectionRange(left.caret, left.caret)
                  })
                }}
                onGo={() => {
                  ask.allow(keysInText(editing))
                  void keep(editing)
                }}
              />
            ) : (
              <span className="pl-2 text-xs text-ink-3">{SAYS.enterToKeep}</span>
            )}
            {/* What is not words, still there — each with a way to take it
                out, kept on the edit's Enter like the words are. */}
            {extras.map((node, i) => (
              <div key={i} data-comment-extra className="relative">
                <Doc body={{ type: 'doc', content: [node] }} />
                <button
                  type="button"
                  data-testid="drop-comment-extra"
                  aria-label={W.remove}
                  title={W.remove}
                  /* Pressed, not clicked: the field keeps the caret, so the
                     blur that would keep the edit does not fire. */
                  onMouseDown={(e) => {
                    e.preventDefault()
                    setExtras((all) => all.filter((_, at) => at !== i))
                  }}
                  className="absolute top-3 right-3 flex size-7 items-center justify-center bg-[rgb(0_0_0/0.55)] transition-colors mouse:hover:bg-[rgb(0_0_0/0.8)]"
                  style={{ borderRadius: 'var(--r-row)', color: '#fff' }}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  )
}

/** The parts of a body that are not the line somebody typed. */
function kept(body: unknown): unknown[] {
  const doc = body as { content?: { type?: string }[] } | null
  return (doc?.content ?? []).filter((n) => n.type !== 'paragraph')
}
