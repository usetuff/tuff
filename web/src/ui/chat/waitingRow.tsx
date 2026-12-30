import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { approvalMeaning, type WaitingQuestion } from '@tracker/shared-schema'
import { api } from '../../data/api.js'
import { APP } from '../../words/app.js'
import { CHAT as W } from '../../words/chat.js'
import { COMMENTS } from '../../words/comments.js'
import { choiceSaid, kindSaid, notTaken, standingIn } from '../Choices.jsx'
import { type Message } from './lines.jsx'

/** The message's row in a list, or null when it is not drawn there. */
export const messageIn = (list: HTMLElement | null, id: string): HTMLElement | null =>
  list?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`) ?? null

/** The same, only when all of it is on the screen. */
export function inFullView(list: HTMLElement | null, id: string): HTMLElement | null {
  const row = messageIn(list, id)
  if (!list || !row) return null
  const box = list.getBoundingClientRect()
  const at = row.getBoundingClientRect()
  return at.top >= box.top && at.bottom <= box.bottom ? row : null
}

/** The question's message with this answer on it, before the server has it; null takes it off again. */
export function answerDrawn(had: Message[], id: string, answer: number | null, by: string | undefined): Message[] {
  return had.map((m) =>
    m.id === id ? { ...m, answer, answered_by_name: answer === null ? null : (by ?? null), can_answer: answer === null } : m,
  )
}

/* How long a question stands before its buttons take a press: longer than
   the second half of a double click, and than an eye takes to see that the
   question changed. */
const HOLD_MS = 700

/**
 * What an agent waits on the reader for, over the line to write on.
 *
 * The oldest question that this reader may answer here, its choices as
 * buttons, and how many wait when there are more. The server says which
 * those are: somebody who may not answer has the question in the messages
 * and no row. Flat, one height for a question from the moment it is drawn,
 * and the list over it holds still or stays at its foot.
 *
 * A question takes another's place here with its buttons where the last
 * one's were, after a press or when the agent takes one back, so they are
 * held for a moment: a press meant for what was there answers nothing. And
 * an approval is written out whole, on as many lines as it needs — the
 * buttons beside words nobody could read to the end would be asking for
 * them unread.
 */
export function WaitingRow({
  waiting,
  list,
  className = '',
  onReach,
  onAnswer,
  onSettled,
}: {
  waiting: readonly WaitingQuestion[]
  /** The list over it, held at its foot as the row comes; a room's holds itself. */
  list?: () => HTMLElement | null
  /** The air under it, where what follows has none of its own. */
  className?: string
  /** To the message that asks. */
  onReach: (q: WaitingQuestion) => void
  /** The press, drawn on the message; null when it was not taken. */
  onAnswer: (q: WaitingQuestion, i: number | null) => void
  /** Read again once the server has said. */
  onSettled: () => Promise<unknown>
}) {
  /* Pressed here: gone at once, and not back with a page asked for before
     the press reached the server. */
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set())
  const [failed, setFailed] = useState<{ id: string; why: 'again' | 'elsewhere' } | null>(null)
  const open = waiting.filter((q) => !gone.has(q.id))
  const q = open[0]
  const row = useRef<HTMLDivElement>(null)
  const shown = q?.id
  // biome-ignore lint/correctness/useExhaustiveDependencies: list only finds the element; another question is the moment
  useLayoutEffect(() => {
    const box = list?.()
    const tall = row.current?.offsetHeight
    if (!box || !tall) return
    const left = box.scrollHeight - box.scrollTop - box.clientHeight
    if (left <= tall + 24) box.scrollTop = box.scrollHeight
  }, [shown])
  /* The question whose buttons take a press; none until it has stood a moment. */
  const [ready, setReady] = useState<string | null>(null)
  /* Whether another stood here before it: those are drawn as held, where the
     first of a room only just opened would blink for nothing. */
  const [after, setAfter] = useState(false)
  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setReady(shown), HOLD_MS)
    return () => {
      clearTimeout(t)
      setReady(null)
      setAfter(true)
    }
  }, [shown])
  if (!q) return null
  const held = ready !== q.id

  const press = async (i: number) => {
    if (held) return
    setFailed(null)
    setGone((had) => new Set(had).add(q.id))
    onAnswer(q, i)
    onReach(q)
    try {
      await api(`/messages/${q.id}/answer`, { method: 'PUT', body: JSON.stringify({ choice: i }) })
    } catch (e) {
      const stands = standingIn(e)
      if (stands) onAnswer(q, stands.answer ?? null)
      else {
        onAnswer(q, null)
        setGone((had) => new Set([...had].filter((id) => id !== q.id)))
        setFailed({ id: q.id, why: notTaken(e) })
      }
    }
    await onSettled().catch(() => {})
  }

  const { approval, choices } = q
  const said = (approval ? approval.what : q.said).replace(/\s+/g, ' ').trim()
  const refused = failed?.id === q.id ? failed.why : null
  return (
    <div
      key={q.id}
      ref={row}
      data-waiting-row={q.id}
      className={`mt-3 flex shrink-0 flex-col gap-1 px-3 py-2 bg-sunken ${className}`}
      style={{ borderRadius: 'var(--r-card)' }}
    >
      <div className={`flex min-w-px gap-2 text-sm ${approval ? 'items-start leading-5' : 'h-6 items-center'}`}>
        <button
          type="button"
          data-waiting-reach
          onClick={() => onReach(q)}
          className={`min-w-px text-left ${approval ? 'flex-1 [overflow-wrap:anywhere]' : 'truncate'}`}
        >
          <span className="text-ink-3">{approval ? APP.asksApproval(q.author_name) : APP.askedBy(q.author_name)}</span>{' '}
          <span className="pl-1 text-ink">{said}</span>
        </button>
        {/* Beside words that wrap, its place is kept while nothing else waits:
            another question coming must not wrap them again. */}
        {(open.length > 1 || approval) && (
          <span className="ml-auto grid shrink-0 justify-items-end tabular-nums text-ink-3">
            {approval && (
              <span aria-hidden className="invisible col-start-1 row-start-1">
                {W.questionsWaiting(10)}
              </span>
            )}
            {open.length > 1 && (
              <span data-waiting-count className="col-start-1 row-start-1">
                {W.questionsWaiting(open.length)}
              </span>
            )}
          </span>
        )}
      </div>
      {/* What a press opens, in our words: the agent's own can say anything. */}
      {approval && (
        <div data-kind={approval.kind} className="min-w-px text-sm leading-5 [overflow-wrap:anywhere]">
          <span className="font-medium text-ink">{kindSaid(approval.kind) ?? `${COMMENTS.kindOther} ${approval.kind}`}</span>
          {approval.ref && (
            <>
              {' '}
              <code
                className="box-decoration-clone px-1 text-xs text-ink-2"
                style={{ borderRadius: 'var(--r-row)', background: 'var(--hover)' }}
              >
                {approval.ref}
              </code>
            </>
          )}
        </div>
      )}
      <div className="flex min-w-px items-center gap-2 overflow-x-auto [scrollbar-width:none]">
        {choices.map((c, i) => {
          const meant = approval ? approvalMeaning(choices, i) : null
          const strong = approval ? meant === 'approve' : c.recommended
          const label = choiceSaid(choices, i, approval) ?? c.label
          return (
            <button
              key={i}
              type="button"
              data-choice={i}
              title={label}
              disabled={held}
              onClick={() => void press(i)}
              className="h-8 max-w-[240px] shrink-0 truncate px-3 text-sm text-ink mouse:hover:brightness-110"
              style={{
                borderRadius: 'var(--r-field)',
                opacity: held && !after ? 1 : undefined,
                background:
                  meant === 'deny' ? 'transparent' : strong ? 'color-mix(in srgb, var(--accent) 16%, transparent)' : 'var(--hover)',
                boxShadow: meant === 'deny' ? 'inset 0 0 0 1px var(--line)' : undefined,
              }}
            >
              {label}
            </button>
          )
        })}
        {refused && (
          <span data-not-answered={refused} className="shrink-0 text-xs text-danger">
            {refused === 'elsewhere' ? COMMENTS.answerAtUsetuff : COMMENTS.couldNotAnswer}
          </span>
        )}
      </div>
    </div>
  )
}
