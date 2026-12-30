import { useLayoutEffect, useRef } from 'react'
import { BAR } from '../../data/words.js'
import { Resizer } from '../kit.jsx'
import { ROOM_KEEPS, THREAD_MAX, THREAD_MIN, THREAD_W, setThreadWidth, threadDragging, useThreadWidth } from './threadWidth.js'

/**
 * The column slides from where it stood to where it now stands when the
 * frame it is in widens for what opens beside it — the room's, and the
 * list of threads'. `docs/specs/chat-threads.md`, "Opening beside the room".
 */
export function useSlideAside(
  column: React.RefObject<HTMLDivElement | null>,
  frame: React.RefObject<HTMLDivElement | null>,
  wideFrame: boolean,
): void {
  const wasWide = useRef(wideFrame)
  const paneWidth = useThreadWidth()
  // biome-ignore lint/correctness/useExhaustiveDependencies: the frame changing width is what slides the room; the pane's width is read as it is then
  useLayoutEffect(() => {
    if (wasWide.current === wideFrame) return
    wasWide.current = wideFrame
    const el = column.current
    const host = frame.current?.parentElement
    if (!el || !host || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return
    /* Where it stood, worked out rather than remembered: the frame is
       centred in its host, so its left edge moved by half of what its
       width did. */
    const pad = getComputedStyle(host)
    const inner = host.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight)
    const half = (Math.min(inner, 824 + paneWidth) - Math.min(inner, 800)) / 2
    if (half < 1) return
    el.animate([{ transform: `translateX(${wideFrame ? half : -half}px)` }, { transform: 'translateX(0)' }], {
      duration: 200,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    })
  }, [wideFrame])
}

/*
 * The thread, or what was shared, beside the room: laid out at its width
 * at once, sliding a little in from the right and fading up as the room
 * slides to make way, and back out the way it came — transform and
 * opacity only, so nothing in the room is laid out more than once. Over
 * the room on a narrow window it is simply there. `docs/specs/chat-threads.md`.
 */
export function Beside({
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
