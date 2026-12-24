import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { isOpened, setOpened } from '../data/opened.js'
import { COMMENTS as W } from '../words/comments.js'

/** Twelve lines of a comment, and the row the button under them takes. */
const LINES = 240
const ROW = 32

/**
 * Something long, shown by its first lines with **Show all** under them —
 * `docs/specs/comments.md`, "A long one folds".
 *
 * Held to one height from the first frame: the lines and the button's row
 * together, whether or not it has been measured yet, so finding out that it
 * is long changes nothing on the screen. Short, it is as tall as it is.
 * Opened, it is remembered on this device under its key.
 */
export function Fold({
  id,
  whole = false,
  onFocusOpen = false,
  children,
}: {
  /** What it is, for remembering it was opened: a comment's id, a task's. */
  id: string
  /** Never folded: the newest comment, one being read beside its words. */
  whole?: boolean
  /** Opened by a caret put in it — a description that is written in place. */
  onFocusOpen?: boolean
  children: ReactNode
}) {
  const [opened, open] = useState(() => isOpened(id))
  const [long, setLong] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const folds = !whole

  useLayoutEffect(() => {
    const el = inner.current
    if (!folds || !el) return
    const measure = () => el.offsetHeight > LINES + ROW
    setLong(measure())
    /* What fills in after the first frame, heard before the next is painted. */
    const seen = new ResizeObserver(() => flushSync(() => setLong(measure())))
    seen.observe(el)
    return () => seen.disconnect()
  }, [folds])

  const shut = folds && !opened
  function turn(on: boolean) {
    setOpened(id, on)
    open(on)
    /* Folded from its foot, its head is brought back into sight. */
    if (!on) requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' }))
  }

  return (
    <div ref={box} data-fold={folds && long ? (shut ? 'shut' : 'open') : undefined} className="flex flex-col">
      <div
        data-fold-body
        /* Clipped down and not across: a description's handles stand in its
           margin. And `clip` rather than `hidden`, which a caret or the
           browser's own find could still scroll inside. */
        style={
          shut
            ? {
                maxHeight: long ? LINES : LINES + ROW,
                overflowY: 'clip',
                ...(long
                  ? {
                      maskImage: 'linear-gradient(to bottom, #000 calc(100% - 48px), transparent)',
                      WebkitMaskImage: 'linear-gradient(to bottom, #000 calc(100% - 48px), transparent)',
                    }
                  : {}),
              }
            : undefined
        }
        onFocusCapture={(e) => {
          if (!shut || !long) return
          /* A link reached by Tab under the fold, or a caret in words that
             are written here: opened, or it is somewhere nobody can see. */
          const at = e.target.getBoundingClientRect().bottom - e.currentTarget.getBoundingClientRect().top
          if (onFocusOpen || at > LINES - 48) turn(true)
        }}
      >
        <div ref={inner} className="flow-root">
          {children}
        </div>
      </div>
      {folds && long && (
        <button
          type="button"
          data-testid={shut ? 'show-whole' : 'show-less'}
          aria-expanded={!shut}
          onClick={() => turn(shut)}
          className="flex shrink-0 items-center self-start text-sm text-ink-2 mouse:hover:text-ink"
          style={{ height: ROW }}
        >
          {shut ? W.showWhole : W.showLess}
        </button>
      )}
    </div>
  )
}
