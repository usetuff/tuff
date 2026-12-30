import { useState } from 'react'
import type { CommentOnObject } from '@tracker/shared-schema'
import { COMMENTS as W } from '../words/comments.js'

/**
 * What an agent suggests, under its comment: Accept and Decline for whoever
 * may edit the document, Withdraw for whoever suggested it, and once it is
 * decided what was said, in the same height.
 */

export type Decision = 'accept' | 'decline' | 'withdraw'
export type Suggestion = NonNullable<CommentOnObject['suggestion']>

/** A decided suggestion in a line. */
export function saidOf(s: Suggestion): string {
  if (s.state === 'accepted') return W.acceptedBy(s.decided_by_name ?? '')
  if (s.state === 'declined') return W.declinedBy(s.decided_by_name ?? '')
  return s.state === 'withdrawn' ? W.withdrawn : W.outOfDate
}

export function SuggestionRow({
  suggestion,
  mine,
  canDecide,
  onDecide,
}: {
  suggestion: Suggestion
  mine: boolean
  canDecide: boolean
  /** False when it was not taken, and may be pressed again. */
  onDecide: (d: Decision) => Promise<boolean>
}) {
  const [failed, setFailed] = useState(false)
  const open = suggestion.state === 'open'
  if (open && !canDecide && !mine) return null
  const press = (d: Decision) => {
    setFailed(false)
    void onDecide(d).then((took) => setFailed(!took))
  }
  const button = (d: Decision, said: string, strong: boolean) => (
    <button
      type="button"
      data-testid={`${d}-suggestion`}
      onClick={() => press(d)}
      className="flex min-h-8 items-center px-3 text-sm text-ink mouse:hover:brightness-110"
      style={{
        borderRadius: 'var(--r-field)',
        background: strong ? 'color-mix(in srgb, var(--accent) 16%, transparent)' : 'transparent',
        boxShadow: strong ? undefined : 'inset 0 0 0 1px var(--line)',
      }}
    >
      {said}
    </button>
  )
  return (
    /* Under the words of the comment: past its face and the gap beside it. */
    <div data-suggestion={suggestion.state} className="flex flex-col gap-2 pr-4 pb-3 pl-[52px]">
      <div className="flex min-h-8 flex-wrap items-center gap-2 text-sm text-ink-3">
        {open ? (
          <>
            {canDecide && button('accept', W.accept, true)}
            {canDecide && button('decline', W.decline, false)}
            {mine && button('withdraw', W.withdraw, false)}
          </>
        ) : (
          <span className="min-w-px break-words">{saidOf(suggestion)}</span>
        )}
      </div>
      {failed && open && (
        <span role="alert" className="text-xs text-danger">
          {W.couldNotDecide}
        </span>
      )}
    </div>
  )
}
