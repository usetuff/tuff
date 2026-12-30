import { useState } from 'react'
import { approvalMeaning, type QuestionApproval, type QuestionChoice } from '@tracker/shared-schema'
import { api, Refused } from '../data/api.js'
import { COMMENTS as W } from '../words/comments.js'
import { Icon } from './glyphs.jsx'
import { notALogin } from './kit.jsx'

/** A choice on its button: the agent's words, or — on an approval — the reader's, by what it means. */
export function choiceSaid(
  choices: readonly QuestionChoice[],
  i: number,
  approval: QuestionApproval | null | undefined,
): string | undefined {
  const label = choices[i]?.label
  if (!approval) return label
  const meant = approvalMeaning(choices, i)
  return meant === 'approve' ? W.approve : meant === 'always' ? W.approveAlways : meant === 'deny' ? W.deny : label
}

/** What an approval of a kind the runner holds lets the agent do, in our words; null for any other kind. */
export function kindSaid(kind: string): string | null {
  return kind === 'git.push'
    ? W.kindGitPush
    : kind === 'branch.delete'
      ? W.kindBranchDelete
      : kind === 'github.merge'
        ? W.kindGithubMerge
        : null
}

/** The answer that stands, when a press was refused because somebody was first. */
export function standingIn(e: unknown): { answer?: number | null; answer_text?: string | null; answered_by_name?: string } | null {
  const said = e instanceof Refused ? (e.said as ReturnType<typeof standingIn> | undefined) : undefined
  return said && (typeof said.answer === 'number' || typeof said.answer_text === 'string') ? said : null
}

/** Why a press was not taken: to be tried again, or — on the workspace's own domain — answered at usetuff.com. */
export function notTaken(e: unknown): 'again' | 'elsewhere' {
  const code = e instanceof Refused ? (e.said as { error?: { code?: string } } | undefined)?.error?.code : undefined
  return code === 'not_on_a_host' ? 'elsewhere' : 'again'
}

/**
 * An agent's question, answered with one press.
 *
 * The choices in the order the agent gave them, the recommended one marked.
 * Pressed, the buttons give way at once to the answer in the same height,
 * and the server's answer replaces it in place; refused because somebody
 * was first, the line says their answer. Nobody to answer — no right to
 * comment here — sees the choices as they are, not as buttons.
 *
 * An approval is drawn the same way with
 * the line it asks about above the buttons, and its fixed choices in the
 * reader's words; Deny quiet, not red — denying is not a mistake. A
 * question folded without an answer says so in the buttons' place.
 *
 * When none of the choices fits, **Other…** under them opens a field in
 * its own place and height, and what is sent there is the answer, drawn
 * the same way — "When none of them fits". Never on an approval, and only
 * for somebody the agent takes work from.
 */
export function Choices({
  on = 'comments',
  id,
  choices,
  answer,
  answerText = null,
  answeredBy,
  canAnswer,
  canAnswerText = false,
  onAnswered,
  meName,
  approval = null,
  closedWhy = null,
  closedMerged = false,
  closedBy = null,
}: {
  /** What asks: a comment on a task, or a message in a conversation. */
  on?: 'comments' | 'messages'
  /** The comment or the message that asks. */
  id: string
  choices: readonly QuestionChoice[]
  answer: number | null | undefined
  /** The person's own words, when they answered with those. */
  answerText?: string | null | undefined
  answeredBy: string | null | undefined
  canAnswer: boolean
  /** Whether Other… is offered: only to somebody the agent takes work from.
      Anybody else presses a choice. */
  canAnswerText?: boolean | null | undefined
  /** Read again once the server has said. */
  onAnswered?: () => void | Promise<void>
  /** Who is pressing, said beside the answer before the server says it. */
  meName?: string
  /** What makes it an approval, when it is one. */
  approval?: QuestionApproval | null | undefined
  /** Folded without an answer: replaced by a newer one, or closed by its agent. */
  closedWhy?: 'replaced' | 'closed' | null | undefined
  /** Folded by a merge pressed on its task. */
  closedMerged?: boolean | null | undefined
  closedBy?: string | null | undefined
}) {
  /* What this press or these words said, before the server has, or the
     answer that stands when it was refused because somebody was first. */
  type Said = { answer: number | null; text: string | null; by: string | null }
  const [picked, setPicked] = useState<Said | null>(null)
  /* Not taken: sent again, or — asked on the workspace's own domain of an
     agent that may push — answered at usetuff.com. */
  const [failed, setFailed] = useState<'again' | 'elsewhere' | null>(null)
  /* The field under the buttons: null while it is the line "Other…". */
  const [other, setOther] = useState<string | null>(null)
  const given = answer != null || answerText != null
  const said: Said | null = given ? { answer: answer ?? null, text: answerText ?? null, by: answeredBy ?? null } : picked

  async function send(sent: { choice: number } | { text: string }) {
    setFailed(null)
    setPicked({ answer: 'choice' in sent ? sent.choice : null, text: 'text' in sent ? sent.text : null, by: meName ?? null })
    try {
      await api(`/${on}/${id}/answer`, { method: 'PUT', body: JSON.stringify(sent) })
      await onAnswered?.()
    } catch (e) {
      const stands = standingIn(e)
      if (stands) {
        setPicked({ answer: stands.answer ?? null, text: stands.answer_text ?? null, by: stands.answered_by_name ?? null })
      } else {
        setPicked(null)
        setFailed(notTaken(e))
      }
      await onAnswered?.()
    }
  }
  const press = (i: number) => void send({ choice: i })
  const write = () => {
    const text = (other ?? '').trim()
    if (text) void send({ text })
  }

  const labelOf = (c: QuestionChoice, i: number) => choiceSaid(choices, i, approval) ?? c.label
  const answeredLine = (i: number | null, text: string | null) => {
    if (i === null) return W.answered(text ?? '')
    if (!approval) return W.answered(choices[i]?.label ?? '')
    if (approval.standing)
      return approval.standing_by_name ? W.allowedWithoutAsking(approval.standing_by_name) : W.allowedWithoutAskingNobody
    const meant = approvalMeaning(choices, i)
    return meant === 'always' ? W.approvedAlways : meant === 'deny' ? W.denied : W.approved
  }

  /* What the kind lets it do, in our words beside the agent's own: the
     line it wrote can say anything, the kind is what a press opens. */
  const held = approval ? kindSaid(approval.kind) : null
  const asks = approval && (
    <div className="flex min-w-px flex-col gap-1">
      <div data-asks className="flex min-w-px flex-wrap items-baseline gap-x-2 text-sm">
        <span className="text-ink-3">{W.asksTo}</span>
        <span className="min-w-px break-words text-ink">{approval.what}</span>
        {approval.ref && (
          <code className="px-1 text-xs text-ink-2" style={{ borderRadius: 'var(--r-row)', background: 'var(--hover)' }}>
            {approval.ref}
          </code>
        )}
      </div>
      <div data-kind={approval.kind} className="flex min-w-px flex-wrap items-baseline gap-x-2 text-sm">
        {held ? (
          <span className="font-medium text-ink">{held}</span>
        ) : (
          <>
            <span className="text-ink-3">{W.kindOther}</span>
            <code className="px-1 text-xs text-ink-2" style={{ borderRadius: 'var(--r-row)', background: 'var(--hover)' }}>
              {approval.kind}
            </code>
          </>
        )}
      </div>
    </div>
  )

  if (said) {
    const denied = approval && said.answer !== null ? approvalMeaning(choices, said.answer) === 'deny' : false
    return (
      <div className="flex flex-col gap-1">
        {asks}
        <div data-answered className="flex min-h-8 items-center gap-2 text-sm text-ink-2">
          <Icon name={denied ? 'close' : 'check'} size={14} className={`shrink-0 ${denied ? 'text-ink-3' : 'text-accent'}`} />
          <span className="min-w-px break-words">
            <span className="text-ink">{answeredLine(said.answer, said.text)}</span>
            {said.by && !approval?.standing && <span className="text-ink-3"> · {said.by}</span>}
          </span>
        </div>
        {/* An Approve the merge on the task spent before any run used it. */}
        {closedMerged && (
          <div data-closed="merged" className="flex min-h-8 items-center gap-2 text-sm text-ink-3">
            <span className="min-w-px break-words">{W.mergedBy(closedBy ?? '')}</span>
          </div>
        )}
      </div>
    )
  }
  if (closedWhy) {
    return (
      <div className="flex flex-col gap-1">
        {asks}
        <div data-closed={closedMerged ? 'merged' : closedWhy} className="flex min-h-8 items-center gap-2 text-sm text-ink-3">
          <span className="min-w-px break-words">
            {closedWhy === 'replaced' ? W.replaced : closedMerged ? W.mergedBy(closedBy ?? '') : W.closedBy(closedBy ?? '')}
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {asks}
      <div data-choices className="flex flex-wrap gap-2">
        {choices.map((c, i) => {
          const quiet = approval ? approvalMeaning(choices, i) === 'deny' : false
          const strong = approval ? approvalMeaning(choices, i) === 'approve' : c.recommended
          return canAnswer ? (
            <button
              key={i}
              type="button"
              data-choice={i}
              data-recommended={c.recommended || undefined}
              onClick={() => press(i)}
              className="flex min-h-8 items-center gap-2 px-3 text-left text-sm text-ink mouse:hover:brightness-110"
              style={{
                borderRadius: 'var(--r-field)',
                background: quiet ? 'transparent' : strong ? 'color-mix(in srgb, var(--accent) 16%, transparent)' : 'var(--hover)',
                boxShadow: quiet ? 'inset 0 0 0 1px var(--line)' : undefined,
              }}
            >
              <span className="break-words">{labelOf(c, i)}</span>
              {c.recommended && <span className="shrink-0 text-xs text-accent">{W.recommended}</span>}
            </button>
          ) : (
            <span
              key={i}
              data-choice={i}
              className="flex min-h-8 items-center gap-2 px-3 text-sm text-ink-2"
              style={{ borderRadius: 'var(--r-field)', boxShadow: 'inset 0 0 0 1px var(--line)' }}
            >
              {labelOf(c, i)}
              {c.recommended && <span className="text-xs text-ink-3">{W.recommended}</span>}
            </span>
          )
        })}
      </div>
      {/* None of them fits: a line, and pressed, a field in its place and
          height — nothing under it moves. Not on an approval. */}
      {canAnswer &&
        canAnswerText &&
        !approval &&
        (other === null ? (
          <button
            type="button"
            data-other
            onClick={() => setOther('')}
            className="flex h-8 items-center self-start px-3 text-left text-sm text-ink-3 mouse:hover:text-ink"
            style={{ borderRadius: 'var(--r-field)' }}
          >
            {W.other}
          </button>
        ) : (
          <form
            data-other-field
            className="flex h-8 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              write()
            }}
          >
            <input
              {...notALogin}
              autoFocus
              data-other-text
              aria-label={W.yourAnswer}
              placeholder={W.yourAnswer}
              maxLength={500}
              value={other}
              onChange={(e) => setOther(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return
                e.stopPropagation()
                setOther(null)
              }}
              className="h-8 min-w-px flex-1 px-3 text-sm text-ink outline-none bg-track"
              style={{ borderRadius: 'var(--r-field)' }}
            />
            <button
              type="submit"
              data-other-send
              disabled={!other.trim()}
              aria-label={W.sendAnswer}
              title={W.sendAnswer}
              className="flex size-8 shrink-0 items-center justify-center text-accent disabled:text-ink-3"
              style={{ borderRadius: 'var(--r-field)', background: 'var(--hover)' }}
            >
              <Icon name="send" size={16} />
            </button>
          </form>
        ))}
      {failed && (
        <span data-not-answered={failed} className="text-xs text-danger">
          {failed === 'elsewhere' ? W.answerAtUsetuff : W.couldNotAnswer}
        </span>
      )}
    </div>
  )
}
