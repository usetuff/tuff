import { useRef, useState } from 'react'
import { CHAT as W } from '../../words/chat.js'
import { Popover } from '../kit.jsx'
import { asDay, CalendarMenu } from '../kit/dates.jsx'
import { dayLabel } from './lines.jsx'

/**
 * A day's line in a room, pressed: the room opened on another day.
 * Today, yesterday, a week and a month back,
 * or any day from the month the product's own date fields open. Slack's
 * menu on the same line, with the days a person says rather than "last
 * week".
 */
export function DayPill({ iso, onDay }: { iso: string; onDay: (day: string) => void }) {
  const [cal, setCal] = useState<{ x: number; y: number; r: number } | null>(null)
  const menu = useRef<HTMLDivElement>(null)
  const back = (days: number, months = 0) => {
    const d = new Date()
    d.setMonth(d.getMonth() - months)
    d.setDate(d.getDate() - days)
    return asDay(d)
  }
  const row = (testId: string, words: string, press: () => void) => (
    <button
      type="button"
      data-row
      data-testid={testId}
      onClick={press}
      className="flex w-full items-center px-3 text-left text-base text-ink"
      style={{ height: 'var(--row-h)' }}
    >
      {words}
    </button>
  )
  return (
    <>
      <Popover
        shape="bare"
        said={W.jumpToDate}
        testId="day-jump"
        width={224}
        sheet={false}
        label={
          <span
            className="px-3 py-1 text-base bg-line text-ink-2 transition-colors mouse:hover:text-ink"
            style={{ borderRadius: 'var(--r-field)' }}
          >
            {dayLabel(iso)}
          </span>
        }
      >
        {(close) => (
          <div ref={menu} data-menu className="py-1">
            {row('day-today', W.today, () => (close(), onDay(back(0))))}
            {row('day-yesterday', W.yesterday, () => (close(), onDay(back(1))))}
            {row('day-week-ago', W.weekAgo, () => (close(), onDay(back(7))))}
            {row('day-month-ago', W.monthAgo, () => (close(), onDay(back(0, 1))))}
            {row('day-pick', W.pickDate, () => {
              /* Where the menu stands, not the line: older messages may have
                 arrived above and carried the line away since. */
              const box = menu.current?.getBoundingClientRect()
              close()
              if (box) setCal({ x: box.left, y: box.top - 8, r: box.right })
            })}
          </div>
        )}
      </Popover>
      {cal && (
        <CalendarMenu
          at={cal}
          value={asDay(new Date(iso))}
          said={W.jumpToDate}
          clearable={false}
          onTake={(on) => {
            setCal(null)
            if (on) onDay(on)
          }}
          onClose={() => setCal(null)}
        />
      )}
    </>
  )
}
