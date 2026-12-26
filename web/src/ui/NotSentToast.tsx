import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { MAX_FILE_BYTES } from '@tracker/shared-schema'
import { dropNotSent, useNotSent, type NotSent } from '../data/notSent.js'
import { ACTS } from '../data/words.js'
import { KIT as W } from '../words/kit.js'
import { Glass } from './Glass.jsx'

/** Longer than Undo's ten seconds: this one is a sentence, with something to do in it. */
const SAID_MS = 15_000
const MOVE_MS = 200

const words = ({ name, why }: NotSent) =>
  why === 'unreadable'
    ? W.couldNotRead(name)
    : why === 'big'
      ? W.fileTooBig(name, Math.round(MAX_FILE_BYTES / 1024 / 1024))
      : W.couldNotSendFile(name)

/**
 * A file that did not go up, at the foot of the screen where Undo is drawn.
 * Over any window
 * open there, since a new task's window takes files too.
 */
export function NotSentToast() {
  const said = useNotSent()
  const [last, setLast] = useState(said)
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (said) return setLast(said)
    const t = setTimeout(() => setLast(null), MOVE_MS)
    return () => clearTimeout(t)
  }, [said])
  useEffect(() => {
    if (!said || held) return
    const t = setTimeout(() => dropNotSent(said.key), SAID_MS)
    return () => clearTimeout(t)
  }, [said, held])

  const shown = said ?? last
  if (!shown) return null
  return createPortal(
    <div
      {...(said ? { 'data-not-sent': shown.why } : {})}
      role="alert"
      className="fixed left-1/2 z-[60] w-max max-w-[calc(100vw-32px)] -translate-x-1/2"
      /* Above a phone's tabs, which are at the foot too. */
      style={{ bottom: 'calc(24px + var(--foot))' }}
    >
      <div
        className="undo-bar"
        data-leaving={said ? undefined : true}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <Glass radius={16} className="flex items-center gap-4 py-2 pr-2 pl-4">
          <span className="max-w-[400px] min-w-px py-1 text-base text-ink [overflow-wrap:anywhere]">{words(shown)}</span>
          <button
            type="button"
            tabIndex={said ? undefined : -1}
            /* The caret stays in the words being written. */
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setHeld(false)
              dropNotSent(shown.key)
            }}
            className="flex h-8 shrink-0 items-center px-3 text-base font-medium text-accent"
            style={{ borderRadius: 'var(--r-pill)' }}
          >
            {ACTS.close}
          </button>
        </Glass>
      </div>
    </div>,
    document.body,
  )
}
