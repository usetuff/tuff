import { Fragment } from 'react'
import type { Piece } from '../data/said.js'

/**
 * One line of the feed, drawn: the project's Activity and a task's own
 * history. The language chose the order (`lineOf`), so each part is drawn by
 * what it is and not by where it stands — the name in ink, the thing as the
 * button that opens it, everything the language says around them quieter.
 */
export function Line({ pieces, onOpen }: { pieces: Piece[]; onOpen?: (() => void) | undefined }) {
  return pieces.map((p, i) => {
    /* A line is drawn once from one event, so a part's place is its key. */
    const key = `${i}`
    if (!p.text.trim()) return <Fragment key={key}>{p.text}</Fragment>
    if (p.of === 'who')
      return (
        <span key={key} className="text-ink">
          {p.text}
        </span>
      )
    if (p.of === 'what')
      return onOpen ? (
        <button key={key} data-open-event onClick={onOpen} className="text-left text-ink">
          {p.text}
        </button>
      ) : (
        <span key={key} data-named className="text-ink">
          {p.text}
        </span>
      )
    return (
      <span key={key} data-detail={p.of === 'detail' ? '' : undefined} className="text-ink-2">
        {p.text}
      </span>
    )
  })
}
