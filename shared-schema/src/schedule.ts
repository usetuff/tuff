import { z } from 'zod'
import { addDays, following, type Repeat } from './repeat.js'

/**
 * The time on a task's repeat, and the moments it names.
 *
 * The days are the rule's (`repeat.ts`); this says when on them, in a zone,
 * and works out the next moment after another. Here rather than in the
 * server because the screen says the same time in the same words, and one
 * rule is kept in one place.
 *
 * A moment is milliseconds since the epoch; a wall time is a date and the
 * minutes since its midnight, in the schedule's zone. The two are turned
 * into each other with `Intl`, which knows every zone's clock changes.
 */

/** How often after its time, in hours: never more often than hourly. */
export const SCHEDULE_HOURS = [1, 2, 3, 4, 6, 8, 12] as const

/** The least and most minutes a run may wait for a runner. */
export const SCHEDULE_WAIT_LEAST = 15
export const SCHEDULE_WAIT_MOST = 7 * 24 * 60

/** Minutes between two wakes of one task, at the least — "no more than once in fifteen minutes". */
export const SCHEDULE_GAP_MINUTES = 15

/** Times in a row a schedule's runs may fail before it stops.
 *  The database's `task_schedule_failures_most` is the same number. */
export const SCHEDULE_FAILURES_MOST = 5

const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const Hours = z
  .int()
  .refine((h) => (SCHEDULE_HOURS as readonly number[]).includes(h), { message: 'Every 1, 2, 3, 4, 6, 8 or 12 hours.' })
const Wait = z.int().min(SCHEDULE_WAIT_LEAST).max(SCHEDULE_WAIT_MOST)
/** An IANA name the runtime knows — `Europe/Paris`. */
const Zone = z
  .string()
  .min(1)
  .max(64)
  .refine((z) => zoneKnown(z), { message: 'A time zone like Europe/Paris.' })

/** The time on a repeat, as it is stored and answered. */
export const RepeatAt = z
  .object({
    /** `HH:MM`, on every day the rule names. */
    time: Time,
    /** The IANA zone the time is in: whoever set it. */
    zone: Zone,
    /** Again every so many hours after `time`, until midnight. */
    hours: Hours.optional(),
    /** Minutes a run may wait for a runner; absent until the next is due. */
    wait: Wait.optional(),
  })
  .strict()
export type RepeatAt = z.infer<typeof RepeatAt>

/** As a request may send it: the zone left out is the sender's own. */
export const RepeatAtInput = RepeatAt.extend({ zone: Zone.optional() }).strict()
export type RepeatAtInput = z.infer<typeof RepeatAtInput>

/** Whether the runtime knows a zone. */
export function zoneKnown(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

/*
 * The local time an agent's work is given in.
 *
 * An agent has no zone of its own and reads UTC, so "today", a due date
 * and "on Friday" were Greenwich's for everybody far from it. Each run it
 * is told the date, the hour and the zone of whoever its work is from: a
 * scheduled run's own zone, or the account's of whoever woke it. Written
 * the same by the runner (`runner/src/fields.js`, which keeps its own copy
 * — it is published alone), a routine's text and MCP's reads.
 */

/** A zone the runtime knows, or null: a zone read from an account is not trusted to be one. */
export function zoneOrNull(zone: unknown): string | null {
  return typeof zone === 'string' && /^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/.test(zone) && zoneKnown(zone) ? zone : null
}

const clocks = new Map<string, Intl.DateTimeFormat>()

/** `Monday, 7 December 2026, 09:00` — the wall clock in a zone, in English words, the same on every runtime. */
export function localNow(zone: string, at: number = Date.now()): string {
  let f = clocks.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hourCycle: 'h23',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    clocks.set(zone, f)
  }
  const p: Record<string, string> = {}
  for (const x of f.formatToParts(at)) p[x.type] = x.value
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute}`
}

/**
 * The line a run's prompt says it in. A zone that is not known — nobody
 * woke it, or an account without a valid one — is UTC, and the line says so.
 */
export function clockLine(zone: unknown, at: number = Date.now()): string {
  const z = zoneOrNull(zone)
  return z
    ? `Now, where the person who gave you this work is: ${localNow(z, at)} (${z}). Read today, due dates and days of the week by this.`
    : `Now: ${localNow('UTC', at)} (UTC). The time zone of the person who gave you this work is not known, so this is UTC.`
}

const formats = new Map<string, Intl.DateTimeFormat>()
function formatFor(zone: string): Intl.DateTimeFormat {
  let f = formats.get(zone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formats.set(zone, f)
  }
  return f
}

/** The wall clock in a zone at a moment: the date, and minutes since its midnight. */
export function wallOf(ms: number, zone: string): { date: string; minutes: number } {
  const parts: Record<string, string> = {}
  for (const p of formatFor(zone).formatToParts(new Date(ms))) parts[p.type] = p.value
  const hour = Number(parts.hour) % 24
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: hour * 60 + Number(parts.minute) }
}

const DAY_MS = 86_400_000

/** How far a zone's clock is ahead of UTC at a moment, in milliseconds. */
function offsetAt(ms: number, zone: string): number {
  const parts: Record<string, string> = {}
  for (const p of formatFor(zone).formatToParts(new Date(ms))) parts[p.type] = p.value
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour) % 24,
    Number(parts.minute),
    Number(parts.second),
  )
  return asUtc - Math.floor(ms / 1000) * 1000
}

/**
 * The moment a wall time names in a zone. A time a clock change skips —
 * 02:30 on the morning clocks go forward — is moved on by the time skipped,
 * 03:30, as a calendar does; a time that happens twice is the first of them.
 */
export function momentOf(date: string, minutes: number, zone: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const wall = Date.UTC(y!, m! - 1, d!, Math.floor(minutes / 60), minutes % 60)
  /* The zone's offset a day either side: a clock changes at most once
     in two days, so the wall time is one of these two readings, or — in
     the hour a change skips — neither, and then the offset before the
     change moves it on by the gap. */
  const before = wall - offsetAt(wall - DAY_MS, zone)
  const after = wall - offsetAt(wall + DAY_MS, zone)
  const reads = (ms: number) => {
    const w = wallOf(ms, zone)
    return w.date === date && w.minutes === minutes
  }
  const both = [Math.min(before, after), Math.max(before, after)]
  return both.find(reads) ?? before
}

/** The minutes of a day a time names: its time, and every `hours` after it until midnight. */
export function slotsOf(at: Pick<RepeatAt, 'time' | 'hours'>): number[] {
  const [h, m] = at.time.split(':').map(Number)
  const first = h! * 60 + m!
  if (!at.hours) return [first]
  const out: number[] = []
  for (let t = first; t < 24 * 60; t += at.hours * 60) out.push(t)
  return out
}

/**
 * The first day on or after `day` that a whole rule names, starting a series
 * there: the next of its weekdays, or its day of the month or of the year,
 * whatever its interval — "every 2 weeks on Monday" set on a Friday runs on
 * the Monday after. The interval counts from that first run, as a due date's
 * does from the date it was set on.
 */
function firstOn(rule: Repeat, day: string): string {
  if (rule.every === 'day') return day
  const { interval: _n, ...once } = rule
  return following(once, addDays(day, -1))
}

/**
 * The next moment a task with a time runs after `after`.
 *
 * `last` is the day (in the schedule's zone) it last ran or was due on,
 * which the rule's intervals count from, as a due date is for a task
 * without a time; null for a time just set, which starts the series on
 * the first day on or after today that the rule names. Missed days are
 * walked past, never made up. The rule is whole (`filled`), and never
 * counted from done.
 */
export function nextRunAt(rule: Repeat, at: RepeatAt, after: number, last: string | null = null): number {
  const zone = at.zone
  const now = wallOf(after, zone)
  const slots = slotsOf(at)
  let day = last === now.date ? now.date : last ? following(rule, last) : firstOn(rule, now.date)
  /* Bounded: an hourly rule's last day a year gone is 365 steps. */
  for (let i = 0; day < now.date && i < 4000; i++) day = following(rule, day)
  if (day < now.date) day = firstOn(rule, now.date)
  for (let tries = 0; tries < 3; tries++) {
    if (day === now.date) {
      const later = slots.find((s) => s > now.minutes)
      if (later !== undefined) {
        const ms = momentOf(day, later, zone)
        if (ms > after) return ms
      }
      day = following(rule, day)
      continue
    }
    const ms = momentOf(day, slots[0]!, zone)
    if (ms > after) return ms
    day = following(rule, day)
  }
  return momentOf(day, slots[0]!, zone)
}
