import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  carriedRule,
  DEFAULT_SETTINGS,
  EVENT_EARLIEST,
  EVENT_LATEST,
  OCCURRENCES_MOST,
  can,
  canonicalZone,
  eventLinkOk,
  eventYearsOk,
  isZone,
  linkHost,
  momentAt,
  occurrencesIn,
  occurrencesOf,
  occurrencesWalked,
  readersKept,
  repeatFits,
  shortestGap,
  wallClock,
  type PermissionInput,
  type Repeat,
} from '../src/index.js'

/**
 * Events: who may make and delete one, said by
 * `can()` as a task's rules are, and the arithmetic of their times.
 */

const member = (over: Partial<PermissionInput> = {}): PermissionInput => ({
  role: 'member',
  settings: DEFAULT_SETTINGS,
  inProject: true,
  rights: ['task.create', 'channel.create'],
  ...over,
})

test('making one is the task.create right; deleting somebody else’s is task.delete', () => {
  assert.equal(can('event.create', member()), true)
  assert.equal(can('event.create', member({ rights: [] })), false)
  assert.equal(can('event.create', member({ rights: ['manage'] })), true)
  assert.equal(can('event.create', member({ inProject: false })), false)
  assert.equal(can('event.create', { role: 'owner', settings: DEFAULT_SETTINGS, rights: [] }), true)
  assert.equal(can('event.create', member({ board: true })), false)
  assert.equal(can('event.create', member({ feedbackPage: true, onItsPage: true })), false)
  /* An agent with the right may, as it may make a task. */
  assert.equal(can('event.create', member({ agent: true, viaMcp: true })), true)

  /* One's own, always, in person. */
  assert.equal(can('event.delete', member({ isAuthor: true, rights: [] })), true)
  /* Somebody else's: task.delete or manage or the owner. */
  assert.equal(can('event.delete', member({ isAuthor: false })), false)
  assert.equal(can('event.delete', member({ isAuthor: false, rights: ['task.delete'] })), true)
  assert.equal(can('event.delete', member({ isAuthor: false, rights: ['manage'] })), true)
  assert.equal(can('event.delete', member({ isAuthor: false, rights: ['edit.any'] })), false)
  assert.equal(can('event.delete', { role: 'owner', settings: DEFAULT_SETTINGS, isAuthor: false }), true)
  assert.equal(can('event.delete', member({ isAuthor: false, inProject: false, rights: ['task.delete'] })), false)
  /* Never through a token, one's own included; never an agent. */
  assert.equal(can('event.delete', member({ isAuthor: true, viaMcp: true })), false)
  assert.equal(can('event.delete', { role: 'owner', settings: DEFAULT_SETTINGS, viaMcp: true }), false)
  assert.equal(can('event.delete', member({ isAuthor: true, agent: true })), false)
  assert.equal(can('event.delete', member({ isAuthor: false, board: true, rights: ['task.delete'] })), false)
})

test('a zone is an IANA name the platform knows', () => {
  for (const z of ['Europe/Paris', 'America/Argentina/Buenos_Aires', 'UTC', 'Asia/Kolkata']) assert.equal(isZone(z), true, z)
  for (const z of ['', 'Mars/Olympus_Mons', 'UTC+3', '../etc', 'Europe/Paris; drop', 'x'.repeat(80), 3])
    assert.equal(isZone(z), false, String(z))
})

test('a link is an absolute http or https address with no name in it', () => {
  for (const l of ['https://meet.example.com/abc', 'http://zoom.us/j/1?pwd=x', 'https://example.com']) assert.equal(eventLinkOk(l), true, l)
  for (const l of [
    'javascript:alert(1)',
    'data:text/html,x',
    'ftp://x.com',
    'https://u:p@x.com',
    'https://u@x.com',
    'meet.example.com',
    'https://x.com/ a',
    '',
  ]) {
    assert.equal(eventLinkOk(l), false, l)
  }
})

test('a wall clock in a zone and back, across the change of clock', () => {
  assert.equal(momentAt('2026-10-24', '10:00', 'Europe/Paris').toISOString(), '2026-10-24T08:00:00.000Z')
  assert.equal(momentAt('2026-10-26', '10:00', 'Europe/Paris').toISOString(), '2026-10-26T09:00:00.000Z')
  assert.deepEqual(wallClock('2026-12-03T18:30:00Z', 'Europe/Paris'), { day: '2026-12-03', time: '19:30' })
  assert.deepEqual(wallClock('2026-12-03T23:30:00Z', 'Asia/Tokyo'), { day: '2026-12-04', time: '08:30' })
})

test('occurrences: computed in the days asked for, the first day first, bounded', () => {
  /* Every weekday from a Wednesday. */
  assert.deepEqual(occurrencesOf({ every: 'week', weekdays: [1, 2, 3, 4, 5] }, '2026-12-02', '2026-12-04', '2026-12-08'), [
    '2026-12-04',
    '2026-12-07',
    '2026-12-08',
  ])
  /* Every other week, years on: the jump keeps the weeks in step. */
  const far = occurrencesOf({ every: 'week', interval: 2, weekdays: [1] }, '2026-01-05', '2036-01-01', '2036-01-31')
  assert.ok(far.length >= 2 && far.length <= 3)
  for (const d of far) assert.equal(new Date(`${d}T00:00:00Z`).getUTCDay(), 1)
  const weeks = (Date.parse(`${far[0]}T00:00:00Z`) - Date.parse('2026-01-05T00:00:00Z')) / 86_400_000 / 7
  assert.equal(weeks % 2, 0)
  /* Daily, a long way on, is a few steps and still the right day. */
  assert.deepEqual(occurrencesOf({ every: 'day', interval: 3 }, '2026-01-01', '2040-01-01', '2040-01-07'), ['2040-01-03', '2040-01-06'])
  /* Never more than asked. */
  assert.equal(occurrencesOf({ every: 'day' }, '2026-01-01', '2026-01-01', '2026-12-31', 10).length, 10)
  /* Monthly on the last day. */
  assert.deepEqual(occurrencesOf({ every: 'month', day: -1 }, '2026-01-31', '2026-02-01', '2026-04-30'), [
    '2026-02-28',
    '2026-03-31',
    '2026-04-30',
  ])

  /* A timed one keeps its clock in its zone; one without a repeat is itself. */
  const timed = {
    all_day: false,
    starts_at: '2026-10-19T08:00:00.000Z',
    ends_at: '2026-10-19T08:30:00.000Z',
    time_zone: 'Europe/Paris',
    repeat: { every: 'week' as const, weekdays: [1] },
  }
  assert.deepEqual(
    occurrencesIn(timed, '2026-10-25', '2026-10-27').map((o) => o.starts_at),
    ['2026-10-26T09:00:00.000Z'],
  )
  assert.deepEqual(occurrencesIn({ ...timed, repeat: null }, '2026-10-01', '2026-10-31'), [
    { starts_at: timed.starts_at, ends_at: timed.ends_at, starts_on: null, ends_on: null },
  ])
  assert.deepEqual(occurrencesIn({ ...timed, repeat: null }, '2026-11-01', '2026-11-30'), [])
  /* A span begun before the days asked for is on them. */
  assert.deepEqual(
    occurrencesIn({ all_day: true, starts_on: '2026-11-28', ends_on: '2026-12-02', time_zone: 'UTC' }, '2026-12-01', '2026-12-07'),
    [{ starts_at: null, ends_at: null, starts_on: '2026-11-28', ends_on: '2026-12-02' }],
  )
})

/* ---------------------------------- the security review of 2 December 2026 */

/** A small generator with a seed, so a failure is the same failure again. */
function seeded(seed: number) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)]!,
  }
}
const DAY_MS = 86_400_000
const dayAt = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const msOf = (on: string) => Date.parse(`${on}T00:00:00Z`)
const EPOCH = msOf('1970-01-01')
const LAST = msOf('2199-12-31')

test('the jump to the days asked for finds what walking every date from the first finds, for every kind of rule', () => {
  const r = seeded(20261202)
  for (let i = 0; i < 1500; i++) {
    const every = r.pick(['day', 'week', 'month', 'year'] as const)
    const rule: Repeat = { every }
    if (r.int(0, 2) === 0) rule.interval = r.pick([r.int(2, 12), r.int(13, 99)])
    if (every === 'week' && r.int(0, 1)) rule.weekdays = [...new Set([r.int(1, 7), r.int(1, 7), r.int(1, 7)])]
    if ((every === 'month' || every === 'year') && r.int(0, 1)) rule.day = r.pick([-1, 1, 15, 28, 29, 30, 31, r.int(1, 31)])
    if (every === 'year' && r.int(0, 1)) rule.month = r.int(1, 12)
    const first = dayAt(r.int(EPOCH, LAST - 400 * DAY_MS))
    /* The days asked for: before the first, around it, or up to twenty years on — the walk it is held to is a step a day. */
    const from = dayAt(
      r.pick([
        msOf(first) - r.int(0, 60) * DAY_MS,
        msOf(first) + r.int(0, 400) * DAY_MS,
        r.int(msOf(first), Math.min(LAST, msOf(first) + 20 * 365 * DAY_MS)),
      ]),
    )
    const to = dayAt(msOf(from) + r.int(0, 99) * DAY_MS)
    const most = r.pick([1, 5, 62, 400])
    assert.deepEqual(
      occurrencesOf(rule, first, from, to, most),
      occurrencesWalked(rule, first, from, to, most),
      JSON.stringify({ rule, first, from, to, most }),
    )
  }
})

test('a monthly event begun long ago is worked out near the days asked for, not walked to them', () => {
  /* Walked, twenty thousand steps ran out before 2026 and it had no days at all. */
  assert.deepEqual(occurrencesOf({ every: 'month', day: 31 }, '0100-01-31', '2026-02-01', '2026-04-30'), [
    '2026-02-28',
    '2026-03-31',
    '2026-04-30',
  ])
  assert.deepEqual(occurrencesOf({ every: 'year', month: 2, day: 29 }, '0104-02-29', '2027-01-01', '2028-12-31'), [
    '2027-02-28',
    '2028-02-29',
  ])
})

test('a read draws at most 62 times of one event', () => {
  assert.equal(OCCURRENCES_MOST, 62)
  const daily = { all_day: true, starts_on: '2031-01-01', ends_on: '2031-01-01', time_zone: 'UTC', repeat: { every: 'day' as const } }
  assert.equal(occurrencesIn(daily, '2031-01-01', '2031-04-09').length, 62)
  const timed = {
    all_day: false,
    starts_at: '2031-01-01T09:00:00Z',
    ends_at: '2031-01-01T09:30:00Z',
    time_zone: 'UTC',
    repeat: { every: 'day' as const },
  }
  assert.equal(occurrencesIn(timed, '2031-01-01', '2031-04-09').length, 62)
})

test('one time a repeat happens ends before the next: shorter than its period', () => {
  const timed = (h: number) => ({
    all_day: false,
    starts_at: '2031-01-01T09:00:00Z',
    ends_at: new Date(Date.parse('2031-01-01T09:00:00Z') + h * 3_600_000).toISOString(),
    time_zone: 'UTC',
  })
  const days = (n: number) => ({
    all_day: true,
    starts_on: '2031-01-01',
    ends_on: dayAt(msOf('2031-01-01') + (n - 1) * DAY_MS),
    time_zone: 'UTC',
  })
  assert.equal(repeatFits(timed(23), { every: 'day' }), true)
  assert.equal(repeatFits(timed(24), { every: 'day' }), false)
  assert.equal(repeatFits(days(1), { every: 'day' }), true)
  assert.equal(repeatFits(days(2), { every: 'day' }), false)
  assert.equal(repeatFits(days(7), { every: 'week' }), true)
  assert.equal(repeatFits(days(8), { every: 'week' }), false)
  assert.equal(repeatFits(timed(13 * 24), { every: 'week', interval: 2 }), true)
  assert.equal(repeatFits(days(28), { every: 'month' }), true)
  assert.equal(repeatFits(days(29), { every: 'month' }), false)
  assert.equal(repeatFits(days(365), { every: 'year' }), true)
  assert.equal(repeatFits(days(366), { every: 'year' }), false)
})

test('an event’s days are between 1970 and 2199', () => {
  assert.equal(EVENT_EARLIEST, '1970-01-01')
  assert.equal(EVENT_LATEST, '2199-12-31')
  const day = (a: string, b = a) => ({ all_day: true, starts_on: a, ends_on: b, time_zone: 'UTC' })
  assert.equal(eventYearsOk(day('1970-01-01', '2199-12-31')), true)
  assert.equal(eventYearsOk(day('1969-12-31')), false)
  assert.equal(eventYearsOk(day('2199-12-31', '2200-01-01')), false)
  assert.equal(
    eventYearsOk({ all_day: false, starts_at: '0100-01-01T00:00:00Z', ends_at: '0100-01-01T01:00:00Z', time_zone: 'UTC' }),
    false,
  )
  /* Its days in its own zone: half an hour before 1970 in UTC is 1970 in Paris. */
  assert.equal(
    eventYearsOk({ all_day: false, starts_at: '1969-12-31T23:30:00Z', ends_at: '1970-01-01T00:30:00Z', time_zone: 'Europe/Paris' }),
    true,
  )
})

test('a zone is kept as the platform spells it, and every casing of it is one clock', () => {
  assert.equal(canonicalZone('europe/PARIS'), 'Europe/Paris')
  assert.equal(canonicalZone('Europe/Paris'), 'Europe/Paris')
  assert.equal(canonicalZone('Mars/Olympus_Mons'), null)
  assert.equal(canonicalZone(42), null)
  /* Two thousand casings of one zone read through: one clock kept, under its own name. */
  const zone = 'Europe/Paris'
  for (let i = 0; i < 2000; i++) {
    const cased = [...zone].map((ch, k) => ((i >> (k % 12)) & 1 ? ch.toUpperCase() : ch.toLowerCase())).join('')
    assert.equal(wallClock('2026-12-03T18:30:00Z', cased).time, '19:30')
  }
  assert.deepEqual(
    readersKept().filter((z) => z.toLowerCase() === zone.toLowerCase()),
    [zone],
  )
  /* And however many zones are read, a few hundred clocks at most. */
  for (const z of Intl.supportedValuesOf('timeZone')) wallClock('2026-12-03T18:30:00Z', z)
  assert.ok(readersKept().length <= 256, String(readersKept().length))
})

test('a link is drawn as its host, a look-alike one in punycode', () => {
  assert.equal(linkHost('https://meet.example.com/abc?x=1'), 'meet.example.com')
  /* A Cyrillic a (U+0430) in place of the Latin a. */
  assert.equal(linkHost('https://\u0430pple.com/join'), 'xn--pple-43d.com')
  assert.equal(linkHost('not a link'), 'not a link')
})

/* ---------------------------------- the second review of 2 December 2026 */

test('days outside 1970 to 2199 are asked about in vain, and never walked to', () => {
  const monthly = { every: 'month' as const, day: 31 }
  assert.deepEqual(occurrencesOf(monthly, '2026-01-31', '9999-09-25', '9999-12-30'), [])
  assert.deepEqual(occurrencesOf({ every: 'year' as const }, '2026-01-31', '9999-01-01', '9999-12-31'), [])
  assert.deepEqual(occurrencesOf({ every: 'day' as const }, '2026-01-31', '+010000-01-01', '+010000-02-01'), [])
  assert.deepEqual(occurrencesOf(monthly, '2026-01-31', '1960-01-01', '1960-03-01'), [])
  /* Asked across the last day, only up to it. */
  assert.deepEqual(occurrencesOf(monthly, '2026-01-31', '2199-12-01', '2200-02-01'), ['2199-12-31'])
  const daily = { all_day: true, starts_on: '2026-01-31', ends_on: '2026-01-31', time_zone: 'UTC', repeat: { every: 'day' as const } }
  assert.deepEqual(occurrencesIn(daily, '9999-09-25', '9999-12-30'), [])
})

test('a weekly rule with a long interval finds its next week by arithmetic', () => {
  /* Every 99 weeks on Monday, from a Wednesday: nothing in this window, at once. */
  assert.deepEqual(occurrencesOf({ every: 'week', interval: 99, weekdays: [1] }, '2026-12-02', '2027-01-01', '2027-04-09'), [])
  assert.deepEqual(occurrencesOf({ every: 'week', interval: 99, weekdays: [1] }, '2026-12-02', '2028-10-01', '2028-11-30'), ['2028-10-23'])
})

test('a repeat is shorter than the fewest days between two of its times', () => {
  const days = (a: string, b: string) => ({ all_day: true, starts_on: a, ends_on: b, time_zone: 'UTC' })
  /* Every day of the week: a day apart, whatever its period. */
  assert.equal(shortestGap({ every: 'week', weekdays: [1, 2, 3, 4, 5, 6, 7] }, '2026-12-07'), 1)
  assert.equal(repeatFits(days('2026-12-07', '2026-12-12'), { every: 'week', weekdays: [1, 2, 3, 4, 5, 6, 7] }), false)
  assert.equal(repeatFits(days('2026-12-07', '2026-12-07'), { every: 'week', weekdays: [1, 2, 3, 4, 5, 6, 7] }), true)
  /* Monday and Friday: four days apart in the week, three around it. */
  assert.equal(shortestGap({ every: 'week', weekdays: [1, 5] }, '2026-12-07'), 3)
  /* Every other week on Monday and Sunday: six days apart in its week, eight across the one skipped. */
  assert.equal(shortestGap({ every: 'week', interval: 2, weekdays: [1, 7] }, '2026-12-07'), 6)
  /* Monthly on the 6th from the 5th: the first day is a date, its next a day on. */
  assert.equal(shortestGap({ every: 'month', day: 6 }, '2027-01-05'), 1)
  assert.equal(repeatFits(days('2027-01-05', '2027-01-31'), { every: 'month', day: 6 }), false)
  assert.equal(repeatFits(days('2027-01-06', '2027-01-31'), { every: 'month', day: 6 }), true)
  assert.equal(shortestGap({ every: 'day', interval: 3 }, '2027-01-05'), 3)
  assert.equal(shortestGap({ every: 'year' }, '2027-01-05'), 365)
})

test('a rule carried with its first day names the new one', () => {
  assert.deepEqual(carriedRule({ every: 'week', weekdays: [1] }, '2027-01-04', '2027-01-06').weekdays, [3])
  assert.deepEqual(carriedRule({ every: 'week', weekdays: [1, 2] }, '2027-01-05', '2027-01-04').weekdays, [1, 7])
  assert.equal(carriedRule({ every: 'month', day: 4 }, '2027-01-04', '2027-02-09').day, 9)
  assert.equal(carriedRule({ every: 'month', day: -1 }, '2027-01-04', '2027-02-09').day, -1)
})
