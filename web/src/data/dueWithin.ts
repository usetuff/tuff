import { daysAfter, onCalendar } from './calendar.js'
import { PLAIN_WEEK, isoDayOf, type Week } from './week.js'
import { keepHere } from './device.js'

/**
 * How far ahead My Tasks looks.
 *
 * Each range is "due by" a day, never "due on" it: what is late is due by
 * every day after it, so it is in all three, first, as the list is already
 * ordered. A task with no due date is in none of them but All.
 */
export type DueWithin = 'all' | 'today' | 'week' | 'month'

const RANGES: readonly DueWithin[] = ['all', 'today', 'week', 'month']

/** The last day a range takes in, or null for every task. `today` is this
    device's day (`calendar.ts`, `today`); the week is the plain one My
    Tasks' calendar draws, since its tasks come from projects with weeks of
    their own. */
export function dueBy(within: DueWithin, today: string, week: Week = PLAIN_WEEK): string | null {
  if (within === 'all') return null
  if (within === 'today') return today
  const [y, m, d] = today.split('-').map(Number)
  if (within === 'month') return onCalendar(new Date(y!, m!, 0))
  const since = (isoDayOf(new Date(y!, m! - 1, d!)) - week.starts + 7) % 7
  return daysAfter(today, 6 - since)
}

/** Whether a task is in the range, by its due date. */
export function isDueBy(dueOn: string | null, by: string | null): boolean {
  if (by === null) return true
  return dueOn !== null && dueOn <= by
}

/* Kept on this device, one per person, as Files' whose-view is
   (`ui/Docs.tsx`, `readDocsView`): two people on one browser each keep
   their own. All is written as nothing. */
const KEY = (me: string) => `my-due:${me}`

export function readDueWithin(me: string): DueWithin {
  try {
    const kept = localStorage.getItem(KEY(me))
    return RANGES.find((r) => r === kept) ?? 'all'
  } catch {
    // Private window, blocked storage: everything.
    return 'all'
  }
}

export function keepDueWithin(me: string, range: DueWithin): void {
  try {
    if (range === 'all') localStorage.removeItem(KEY(me))
    else keepHere(KEY(me), range)
  } catch {
    // Kept for this visit only.
  }
}
