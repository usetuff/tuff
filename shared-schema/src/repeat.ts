import { z } from 'zod'

/**
 * A task's repeat rule, and the arithmetic of its next date.
 *
 * Here rather than in the server because two sides read it: the server makes
 * the next one with `nextDue`, and the picker on the web suggests rules from
 * the date it is showing with the same `filled`. One rule, one place.
 *
 * Every date here is `YYYY-MM-DD` and every sum is done on UTC dates. A due
 * date is a day on the calendar with no zone, and adding a week to it in
 * local time walks it an hour off at a clock change — at midnight, a day off.
 */

/** ISO weekday numbers: Monday 1 … Sunday 7. */
export const Weekday = z.int().min(1).max(7)

export const Repeat = z
  .object({
    every: z.enum(['day', 'week', 'month', 'year']),
    /** Every how many days, weeks, months or years. Absent means 1. */
    interval: z.int().min(1).max(99).optional(),
    /** For a week: the days it falls on, Monday 1 … Sunday 7. */
    weekdays: z.array(Weekday).min(1).max(7).optional(),
    /** For a month or a year: the day of the month, or -1 for the last. */
    day: z
      .int()
      .min(-1)
      .max(31)
      .refine((d) => d !== 0)
      .optional(),
    /** For a year: the month, 1 … 12. */
    month: z.int().min(1).max(12).optional(),
    /** From the old due date (the default), or from the day it was done. */
    from: z.enum(['due', 'done']).optional(),
  })
  .strict()
export type Repeat = z.infer<typeof Repeat>

const DAY = 86_400_000

/**
 * The days an event may be on, its first and its last.
 * The security review of 2 December 2026: a date the
 * database takes reaches back to the year 1, and a repeat begun then was
 * worked out from then on every read. Asked by the server and again by the
 * row (`event_years`, migration 364); and no read asks about days outside
 * them (`rangeOf`, `occurrencesOf`).
 */
export const EVENT_EARLIEST = '1970-01-01'
export const EVENT_LATEST = '2199-12-31'

function parse(on: string): { y: number; m: number; d: number } {
  const [y, m, d] = on.split('-').map(Number)
  return { y: y!, m: m!, d: d! }
}
function utc(on: string): number {
  const { y, m, d } = parse(on)
  return Date.UTC(y, m - 1, d)
}
function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}
/** Days in a month, `m` from 1. */
function daysIn(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
/** ISO weekday of a date: Monday 1 … Sunday 7. */
export function weekdayOf(on: string): number {
  const w = new Date(utc(on)).getUTCDay()
  return w === 0 ? 7 : w
}
/* Which week a date is in, counted in Mondays from 5 January 1970. */
const MONDAY = Date.UTC(1970, 0, 5)
function weekOf(on: string): number {
  return Math.floor((utc(on) - MONDAY) / DAY / 7)
}
export function addDays(on: string, n: number): string {
  return iso(utc(on) + n * DAY)
}
/** A day of a month, the last day of it for -1 or for a day it does not have. */
function dayOf(y: number, m: number, day: number): string {
  const last = daysIn(y, m)
  const d = day === -1 ? last : Math.min(day, last)
  return iso(Date.UTC(y, m - 1, d))
}
/** Months on from a date, the day held where the month has it. */
function addMonths(on: string, n: number): string {
  const { y, m, d } = parse(on)
  const at = y * 12 + (m - 1) + n
  return dayOf(Math.floor(at / 12), (at % 12) + 1, d)
}

/**
 * The rule whole, its missing parts read off a date — the task's due date,
 * or today. "Every week" on a Friday is Fridays; "every month" on the 14th is
 * the 14th. What is stored is always whole, so reading it never needs the
 * date beside it. Counting from done needs none of them, and keeps none.
 */
export function filled(rule: Repeat, anchor: string): Repeat {
  const { m, d } = parse(anchor)
  const interval = rule.interval && rule.interval > 1 ? { interval: rule.interval } : {}
  if (rule.from === 'done') return { every: rule.every, ...interval, from: 'done' }
  if (rule.every === 'day') return { every: 'day', ...interval }
  if (rule.every === 'week') {
    const days = [...new Set(rule.weekdays?.length ? rule.weekdays : [weekdayOf(anchor)])].sort((a, b) => a - b)
    return { every: 'week', ...interval, weekdays: days }
  }
  if (rule.every === 'month') return { every: 'month', ...interval, day: rule.day ?? d }
  return { every: 'year', ...interval, month: rule.month ?? m, day: rule.day ?? d }
}

/** The first date after `after` that a whole rule names. */
export function following(rule: Repeat, after: string): string {
  const n = rule.interval ?? 1
  if (rule.every === 'day') return addDays(after, n)
  if (rule.every === 'week') {
    const days = rule.weekdays?.length ? rule.weekdays : [weekdayOf(after)]
    /* Weeks counted from Monday to Monday; a day is on the rule when its
       week is a whole number of intervals from the old date's week. So it
       is a later day of this week, or the first of the week n on — worked
       out, not walked: a day at a time was seven hundred steps for every
       99 weeks (the second security review of 2 December 2026). */
    const was = weekdayOf(after)
    let later = 8
    let soonest = 8
    for (const d of days) {
      if (d > was && d < later) later = d
      if (d < soonest) soonest = d
    }
    return later < 8 ? addDays(after, later - was) : addDays(after, 7 * n - was + soonest)
  }
  const { y, m } = parse(after)
  if (rule.every === 'month') {
    const day = rule.day ?? parse(after).d
    for (let k = 0; k <= 2; k++) {
      const at = y * 12 + (m - 1) + k * n
      const on = dayOf(Math.floor(at / 12), (at % 12) + 1, day)
      if (on > after) return on
    }
    return addMonths(after, n)
  }
  const month = rule.month ?? m
  const day = rule.day ?? parse(after).d
  for (let k = 0; k <= 2; k++) {
    const on = dayOf(y + k * n, month, day)
    if (on > after) return on
  }
  return dayOf(y + n, month, day)
}

/**
 * The next one's due date.
 *
 * `due` is the old due date or null; `today` is the finisher's day, in their
 * zone, worked out by whoever calls this. From the old date — so a late
 * Friday report stays on Fridays — and walked on until it is today or
 * later, so the next one is never born already late. Counting from done is
 * today plus the interval.
 */
export function nextDue(rule: Repeat, due: string | null, today: string): string {
  const n = rule.interval ?? 1
  if (rule.from === 'done') {
    if (rule.every === 'day') return addDays(today, n)
    if (rule.every === 'week') return addDays(today, 7 * n)
    if (rule.every === 'month') return addMonths(today, n)
    return addMonths(today, 12 * n)
  }
  let on = following(rule, due ?? today)
  /* Bounded: a daily rule on a date ten years gone is 3 650 steps, and a
     date the schema allows can be further. Past the bound, today's
     following date is the same answer reached at once. */
  for (let i = 0; on < today && i < 10_000; i++) on = following(rule, on)
  if (on < today) on = following(rule, addDays(today, -1))
  return on
}

/** Days between two dates, `b - a`. */
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / DAY)
}

/**
 * The days a repeating event falls on from `from` to `to`, both included.
 * Computed, never stored: the event is one
 * row, and these are worked out from its first day and its rule with the
 * same arithmetic as a task's next date.
 *
 * Its first day is the first of them whatever the rule says, as a task's due
 * date is where its rule starts; each after it is the rule's next date. A
 * rule counted from the day something is done has no next date for a thing
 * that is never done, and names the first day alone.
 *
 * Bounded twice: at most `most` days, and a jump to near `from` for every
 * rule, so the cost is the days in the window and never the event's age. A
 * monthly event begun in the year 100 was twenty thousand steps a read until
 * the security review of 2 December 2026 found it. The rule is read whole
 * off the first day (`filled`), as every event's is stored.
 */
export function occurrencesOf(rule: Repeat, first: string, from: string, to: string, most = 400): string[] {
  const out: string[] = []
  /* Only the days an event may have (`EVENT_EARLIEST` … `EVENT_LATEST`):
     every date compared below is then four digits of year, and none is
     ever written `+010000-…`, which sorts before `9999-…` as text and let
     a monthly walk run on to the end of what a date can be — the second
     security review of 2 December 2026. */
  if (from > EVENT_LATEST || to < EVENT_EARLIEST || !/^\d{4}-/.test(from) || !/^\d{4}-/.test(to)) return out
  if (from < EVENT_EARLIEST) from = EVENT_EARLIEST
  if (to > EVENT_LATEST) to = EVENT_LATEST
  if (first > to || most <= 0) return out
  if (rule.from === 'done') return first >= from ? [first] : []
  const whole = filled(rule, first)
  /* Every loop below takes a date it keeps from the first few steps on: a
     few to come near `from`, then one a step. */
  const steps = most + 16
  const n = whole.interval ?? 1
  if (whole.every === 'month' || whole.every === 'year') {
    /* After the first day, a monthly rule's dates are its day in every n-th
       month counted from the first day's month — that month's own too, when
       it falls later in it — and a yearly one's its month and day in every
       n-th year. So the walk starts on the step of that grid just before
       `from`. */
    if (first >= from) out.push(first)
    const f = parse(first)
    const step = whole.every === 'month' ? n : 12 * n
    const at0 = f.y * 12 + (whole.every === 'year' ? (whole.month ?? f.m) : f.m) - 1
    const w = parse(from)
    let j = Math.max(0, Math.floor((w.y * 12 + w.m - 1 - at0) / step) - 1)
    for (let i = 0; i < steps && out.length < most; i++, j++) {
      const at = at0 + j * step
      const on = dayOf(Math.floor(at / 12), (at % 12) + 1, whole.day ?? f.d)
      if (on > to) break
      if (on > first && on >= from) out.push(on)
    }
    return out
  }
  let on = first
  /* A day before `from`, a whole number of the rule's periods after the first
     day, from which the rule's next dates are the same as from the first. It
     is not taken itself: on a weekly rule it is the first day's weekday,
     which the rule may not name. */
  const period = whole.every === 'day' ? n : 7 * n
  const behind = daysBetween(first, from)
  if (behind > 2 * period) {
    const back = addDays(first, (Math.floor(behind / period) - 1) * period)
    on = following(whole, back)
  }
  for (let i = 0; i < steps && on <= to && out.length < most; i++) {
    if (on >= from) out.push(on)
    on = following(whole, on)
  }
  return out
}

/** The first date after `after` a whole rule names, found a day at a time for a week — what `following` was, for the test that holds it to it. */
function followingByDays(rule: Repeat, after: string): string {
  if (rule.every !== 'week') return following(rule, after)
  const n = rule.interval ?? 1
  const days = rule.weekdays?.length ? rule.weekdays : [weekdayOf(after)]
  for (let i = 1; i <= 7 * n + 7; i++) {
    const on = addDays(after, i)
    if ((weekOf(on) - weekOf(after)) % n === 0 && days.includes(weekdayOf(on))) return on
  }
  return addDays(after, 7 * n)
}

/**
 * The same, walked one date at a time from the first day — what
 * `occurrencesOf` was before its jumps, kept for the test that holds the
 * jumps to it. Never for a read: its cost is the event's age.
 */
export function occurrencesWalked(rule: Repeat, first: string, from: string, to: string, most = 400): string[] {
  const out: string[] = []
  if (first > to || most <= 0) return out
  if (rule.from === 'done') return first >= from ? [first] : []
  const whole = filled(rule, first)
  let on = first
  for (let i = 0; i < 10_000_000 && on <= to && out.length < most; i++) {
    if (on >= from) out.push(on)
    on = followingByDays(whole, on)
  }
  return out
}

/**
 * How long one period of a rule is at its shortest, in days: a day's
 * interval, a week's seven, a month's twenty-eight — February's — and a
 * year's 365. A repeating event lasts less than one, as Google Calendar
 * asks, so its occurrences never overlap.
 */
export function periodDays(rule: Repeat): number {
  const n = rule.interval ?? 1
  if (rule.every === 'day') return n
  if (rule.every === 'week') return 7 * n
  if (rule.every === 'month') return 28 * n
  return 365 * n
}

/**
 * The fewest days between two dates a rule names from `first` on: its
 * period's shortest, or for a week the smallest gap between the days it
 * names, around the week and over the weeks it skips — and the gap from
 * the first day, which is a date whatever the rule says, to the rule's next.
 * A repeating event lasts less than this, so no two of its times overlap —
 * the second security review of 2 December 2026: every day of the week, six
 * days long, was thirteen copies a week.
 */
export function shortestGap(rule: Repeat, first: string): number {
  const whole = filled(rule, first)
  const n = whole.interval ?? 1
  let gap = periodDays(whole)
  if (whole.every === 'week' && whole.weekdays?.length) {
    const days = [...new Set(whole.weekdays)].sort((a, b) => a - b)
    for (let i = 1; i < days.length; i++) gap = Math.min(gap, days[i]! - days[i - 1]!)
    gap = Math.min(gap, 7 * n - (days[days.length - 1]! - days[0]!))
  }
  return Math.min(gap, daysBetween(first, following(whole, first)))
}

/**
 * A whole rule carried with its first day: the weekdays it names moved by
 * the days it moved, and a day of the month or of the year that was its
 * first day's now the new one's. Anything else it said stays.
 */
export function carriedRule(rule: Repeat, from: string, to: string): Repeat {
  const by = daysBetween(from, to)
  if (by === 0) return rule
  if (rule.every === 'week' && rule.weekdays) {
    return { ...rule, weekdays: [...new Set(rule.weekdays.map((w) => ((((w - 1 + by) % 7) + 7) % 7) + 1))].sort((a, b) => a - b) }
  }
  const [, fm, fd] = from.split('-').map(Number)
  const [, tm, td] = to.split('-').map(Number)
  if (rule.every === 'month' && rule.day === fd) return { ...rule, day: td! }
  if (rule.every === 'year' && rule.day === fd && rule.month === fm) return { ...rule, day: td!, month: tm! }
  return rule
}
