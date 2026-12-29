import { daysAfter } from './calendar.js'

/**
 * From when a search asks — `docs/specs/palette.md`, "From when".
 *
 * Two days, either of them empty: that is what the address holds and what
 * the calendars change. The menu's named stretches are worked out from
 * them, so an address sent to somebody opens on the name it was sent under.
 */
export type When = { from: string; to: string }
export type Stretch = 'any' | 'week' | 'month' | 'year' | 'custom'

export const ANY_TIME: When = { from: '', to: '' }
const BACK = { week: 7, month: 30, year: 365 } as const

/** A stretch as days. A range of one's own starts at the week, to be changed. */
export function daysOf(stretch: Stretch, today: string): When {
  if (stretch === 'any') return ANY_TIME
  if (stretch === 'custom') return { from: daysAfter(today, -BACK.week), to: today }
  return { from: daysAfter(today, -BACK[stretch]), to: '' }
}

/** Which name the days go by. */
export function stretchOf(when: When, today: string): Stretch {
  if (!when.from && !when.to) return 'any'
  if (when.to) return 'custom'
  return (['week', 'month', 'year'] as const).find((s) => daysOf(s, today).from === when.from) ?? 'custom'
}

/** The days as the server is asked: this device's midnights, the last day whole. */
export function instants(when: When): { since?: string; until?: string } {
  const midnight = (day: string) => {
    const [y, m, d] = day.split('-').map(Number)
    return new Date(y!, m! - 1, d!).toISOString()
  }
  return {
    ...(when.from ? { since: midnight(when.from) } : {}),
    ...(when.to ? { until: midnight(daysAfter(when.to, 1)) } : {}),
  }
}
