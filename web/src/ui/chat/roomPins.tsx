import { createContext, useLayoutEffect, useRef, type RefObject } from 'react'
import type { PinnedMessage } from '@tracker/shared-schema'
import { CHAT as W } from '../../words/chat.js'
import { DOCS } from '../../words/docs.js'
import { Icon } from '../glyphs.jsx'
import { Popover } from '../kit.jsx'
import { type Message, clock, day, dayLabel } from './lines.jsx'

/**
 * What is pinned in the open room, and the press that pins a message or
 * lets it go. Null where no room is around the
 * message: the Threads list draws the same rows and pins nothing.
 */
export const RoomPins = createContext<{ on: (id: string) => boolean; turn: (m: Message, pinned: boolean) => void } | null>(null)

/**
 * One line over the history while something is pinned: how the latest one
 * begins, and how many there are. Pressed, it is the list; a row in it
 * takes the room to that message.
 */
export function PinnedLine({
  pins,
  sheet,
  onReach,
  onUnpin,
}: {
  pins: PinnedMessage[]
  /** The history, which stays where it is as the line comes and goes. */
  sheet: RefObject<HTMLDivElement | null>
  onReach: (p: PinnedMessage) => void
  onUnpin: (p: PinnedMessage) => void
}) {
  const shown = pins.length > 0
  const was = useRef(shown)
  useLayoutEffect(() => {
    if (was.current === shown) return
    was.current = shown
    if (sheet.current) sheet.current.scrollTop += shown ? LINE : -LINE
  }, [shown, sheet])
  const first = pins[0]
  if (!first) return null
  const says = (p: PinnedMessage) => p.said || W.pinnedFile
  return (
    <div data-pinned-line className="shrink-0" style={{ height: LINE }}>
      <Popover
        shape="bare"
        width={360}
        testId="pinned-messages"
        said={W.pinnedMessages(pins.length)}
        label={
          <span
            data-control
            className="flex h-8 max-w-[360px] min-w-px items-center gap-2 px-3 text-base"
            style={{ borderRadius: 'var(--r-row)' }}
          >
            <Icon name="pin" size={16} className="shrink-0 text-ink-3" />
            <span className="min-w-px truncate text-ink-2">{says(first)}</span>
            {pins.length > 1 && <span className="shrink-0 tabular-nums text-ink-3">{pins.length}</span>}
          </span>
        }
      >
        {(close) => (
          <div data-menu className="max-h-[min(400px,56vh)] overflow-y-auto py-1">
            {pins.map((p) => (
              <div key={p.id} data-pinned-message className="group flex items-center pr-2">
                <button
                  data-row
                  onClick={() => {
                    close()
                    onReach(p)
                  }}
                  className="flex min-w-px flex-1 flex-col gap-1 px-3 py-2 text-left"
                >
                  <span className="flex w-full min-w-px items-baseline gap-2">
                    <span className="min-w-px truncate text-base font-medium text-ink">{p.author_name}</span>
                    <span className="shrink-0 text-sm text-ink-3">
                      {day(p.created_at) === day(new Date().toISOString()) ? clock(p.created_at) : dayLabel(p.created_at)}
                    </span>
                  </span>
                  <span className="line-clamp-2 w-full text-base text-ink-2">{says(p)}</span>
                </button>
                <button
                  aria-label={DOCS.unpin}
                  title={DOCS.unpin}
                  data-testid="unpin-message"
                  data-control
                  onClick={() => {
                    if (pins.length === 1) close()
                    onUnpin(p)
                  }}
                  className="flex size-8 shrink-0 items-center justify-center text-ink-3"
                  style={{ borderRadius: 'var(--r-row)' }}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </Popover>
    </div>
  )
}
const LINE = 40
