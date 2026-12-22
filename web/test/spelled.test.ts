import { test } from 'node:test'
import assert from 'node:assert/strict'
import { grammarOf, type Grammar } from '../src/data/grammar.js'
import { SPELLED } from '../src/words/hy/grammar.js'

/*
 * Chrome, Edge and Electron have no Armenian in their ICU:
 * `Intl.DateTimeFormat.supportedLocalesOf(['hy-AM'])` is empty there, and
 * every formatter asked for `hy-AM` answers in American English. Armenian
 * keeps CLDR's own words for that (`SPELLED`, `web/src/words/hy/grammar.ts`)
 * — `docs/specs/languages.md`, "Grammar".
 *
 * Here Node is made into that browser: the four kinds of `Intl` the page
 * formats with say they lack Armenian, and answer American English when
 * asked for it anyway. What the table spells then has to be what Node's
 * full ICU — CLDR 48, the table's release — says in `hy-AM`, day for day,
 * and nothing may come out in English.
 */

const NBSP = ' '
const KINDS = ['DateTimeFormat', 'NumberFormat', 'ListFormat', 'RelativeTimeFormat'] as const
type Kind = (typeof KINDS)[number]
type Maker = { new (locales?: string | string[], options?: object): object; supportedLocalesOf(l: string | string[]): string[] }

const armenian = (l: unknown) => typeof l === 'string' && /^hy(?:-|$)/i.test(l)

/* `Intl` as Chromium has it, for as long as `run` runs. */
function asChromium<T>(run: () => T): T {
  const real = Object.fromEntries(KINDS.map((k) => [k, (Intl as unknown as Record<Kind, Maker>)[k]])) as Record<Kind, Maker>
  for (const k of KINDS) {
    const Real = real[k]
    const Cut = function (locales?: string | string[], options?: object) {
      const asked = [locales ?? []].flat()
      return new Real(asked.some(armenian) ? 'en-US' : locales, options)
    } as unknown as Maker
    Cut.supportedLocalesOf = (l) => Real.supportedLocalesOf(l).filter((x) => !armenian(x))
    Cut.prototype = Real.prototype
    Object.defineProperty(Intl, k, { value: Cut, configurable: true, writable: true })
  }
  try {
    return run()
  } finally {
    for (const k of KINDS) Object.defineProperty(Intl, k, { value: real[k], configurable: true, writable: true })
  }
}

const L = 'hy-AM'
const DEC19 = new Date(2026, 11, 19, 13, 3)
const SEP1 = new Date(2026, 8, 1, 9, 4)

test('without the table, a browser with no Armenian writes American English', () => {
  const said = asChromium(() => {
    const g = grammarOf('hy')
    return [g.shortDay(DEC19), g.time(DEC19), g.andList(['Ա', 'Բ', 'Գ']), g.relative(-5, 'minute'), g.duration(90), g.count(12_345.5)]
  })
  assert.deepEqual(said, ['Dec 19', '1:03 PM', 'Ա, Բ, and Գ', '5 minutes ago', '1 hr 30 min', '12,345.5'])
})

test('with it, Armenian is written as CLDR writes it', () => {
  const g = asChromium(() => grammarOf('hy', SPELLED))
  const said = asChromium(() => ({
    shortDay: g.shortDay(DEC19),
    shortDayYear: g.shortDay(DEC19, { year: true }),
    longDay: g.longDay(DEC19),
    longDayYear: g.longDay(DEC19, { year: true }),
    fullDay: g.fullDay(DEC19),
    fullDayYear: g.fullDay(DEC19, { year: true }),
    numericDay: g.numericDay(SEP1),
    dayFirst: g.dayFirst,
    weekdays: (['long', 'short', 'narrow'] as const).map((w) => g.weekday(DEC19, w)),
    month: g.monthName(DEC19),
    monthShort: g.monthName(DEC19, 'short'),
    monthYear: g.monthName(DEC19, 'long', { year: true }),
    monthShortYear: g.monthName(DEC19, 'short', { year: true }),
    time: [g.time(DEC19), g.time(SEP1), g.time(SEP1, { hour: '2-digit' }), g.time(SEP1, { hour: '2-digit', bare: true })],
    yerevan: g.time(Date.UTC(2026, 11, 19, 9, 30), { zone: 'Asia/Yerevan' }),
    dayTime: g.dayTime(SEP1, { hour: '2-digit' }),
    range: [g.dayTimeRange(SEP1, new Date(2026, 8, 1, 15, 5)), g.dayTimeRange(SEP1, DEC19)],
    relative: [
      g.relative(0, 'minute'),
      g.relative(-5, 'minute'),
      g.relative(-1, 'hour'),
      g.relative(-3, 'hour'),
      g.relative(-1, 'day'),
      g.relative(-2, 'day'),
      g.relative(-6, 'day'),
    ],
    lists: [g.andList(['Ա', 'Բ', 'Գ']), g.orList(['Ա', 'Բ', 'Գ']), g.andList(['Ա', 'Բ'])],
    duration: [g.duration(45), g.duration(90), g.duration(120)],
    numbers: [
      g.count(1234),
      g.count(12_345.5),
      g.number(2.6, { min: 1, max: 1 }),
      g.compact(1_234_567),
      g.compact(850_000),
      g.dollars(4.8),
    ],
  }))
  assert.deepEqual(said, {
    shortDay: '19 դեկ',
    shortDayYear: '19 դեկ, 2026 թ.',
    longDay: 'դեկտեմբերի 19',
    longDayYear: '19 դեկտեմբերի, 2026 թ.',
    fullDay: 'դեկտեմբերի 19, շաբաթ',
    fullDayYear: '2026 թ. դեկտեմբերի 19, շաբաթ',
    numericDay: '01.09',
    dayFirst: true,
    weekdays: ['շաբաթ', 'շբթ', 'Շ'],
    month: 'դեկտեմբեր',
    monthShort: 'դեկ',
    monthYear: '2026 թ․ դեկտեմբեր',
    monthShortYear: '2026 թ. դեկ',
    time: ['13:03', '9:04', '09:04', '09:04'],
    yerevan: '13:30',
    dayTime: '1 սեպ, 09:04',
    range: ['1 սեպ, 9:04–15:05', '1 սեպ, 09:04 – 19 դեկ, 13:03'],
    relative: ['այս րոպեին', '5 րոպե առաջ', '1 ժամ առաջ', '3 ժամ առաջ', 'երեկ', 'նախանցյալ օրը', '6 օր առաջ'],
    lists: ['Ա, Բ և Գ', 'Ա, Բ կամ Գ', 'Ա և Բ'],
    duration: ['45 ր', '1 ժ 30 ր', '2 ժ'],
    numbers: ['1234', `12${NBSP}345,5`, '2,6', `1,2${NBSP}մլն`, `850${NBSP}հզր`, `4,80${NBSP}$`],
  })
})

test('a day that is no day reads Invalid Date from the table too, and throws nothing', () => {
  const g = asChromium(() => grammarOf('hy', SPELLED))
  const none = new Date(Number.NaN)
  for (const f of [g.shortDay, g.longDay, g.fullDay, g.numericDay, g.weekday, g.monthName, g.time, g.dayTime])
    assert.equal(f(none), 'Invalid Date')
})

/* Day for day against the full ICU: the table is CLDR's, not a likeness of it. */
test('every value the table spells is the one Node’s full ICU writes', () => {
  const g: Grammar = asChromium(() => grammarOf('hy', SPELLED))
  const days: Date[] = []
  for (let m = 0; m < 12; m++)
    for (let wd = 0; wd < 7; wd++) days.push(new Date(2026, m, 1 + wd + (m % 3) * 7, [0, 9, 13, 23][wd % 4]!, [5, 4, 3, 59][m % 4]!))
  days.push(new Date(2025, 11, 31, 23, 59), new Date(2027, 0, 1, 0, 0))
  const want = (o: Intl.DateTimeFormatOptions, d: Date) => d.toLocaleString(L, o)
  asChromium(() => {
    for (const d of days) {
      const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
      const at = d.toISOString()
      for (const year of [false, true]) {
        const y: Intl.DateTimeFormatOptions = year ? { year: 'numeric' } : {}
        assert.equal(g.shortDay(d, { year }), want({ day: 'numeric', month: 'short', ...y }, d), `shortDay ${at}`)
        assert.equal(g.longDay(d, { year }), want({ day: 'numeric', month: 'long', ...y }, d), `longDay ${at}`)
        assert.equal(g.fullDay(d, { year }), want({ weekday: 'long', day: 'numeric', month: 'long', ...y }, d), `fullDay ${at}`)
        for (const w of ['long', 'short'] as const)
          assert.equal(g.monthName(d, w, { year }), want({ month: w, ...y }, d), `month ${w} ${at}`)
      }
      assert.equal(g.shortDay(utc, { zone: 'UTC' }), want({ day: 'numeric', month: 'short', timeZone: 'UTC' }, utc), `shortDay UTC ${at}`)
      assert.equal(g.numericDay(d), want({ day: 'numeric', month: 'numeric' }, d), `numericDay ${at}`)
      for (const w of ['long', 'short', 'narrow'] as const) assert.equal(g.weekday(d, w), want({ weekday: w }, d), `weekday ${w} ${at}`)
      for (const hour of ['numeric', '2-digit'] as const) {
        assert.equal(g.time(d, { hour }), want({ hour, minute: '2-digit' }, d), `time ${hour} ${at}`)
        assert.equal(g.dayTime(d, { hour }), want({ day: 'numeric', month: 'short', hour, minute: '2-digit' }, d), `dayTime ${at}`)
      }
      for (const zone of ['UTC', 'Asia/Yerevan', 'America/Los_Angeles'])
        assert.equal(g.time(d, { zone }), want({ hour: 'numeric', minute: '2-digit', timeZone: zone }, d), `time ${zone} ${at}`)
    }
  })
  /* The real Intl, out of the stub, for what ICU says. */
  const range = new Intl.DateTimeFormat(L, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const rtf = new Intl.RelativeTimeFormat(L, { numeric: 'auto' })
  const and = new Intl.ListFormat(L, { type: 'conjunction' })
  const or = new Intl.ListFormat(L, { type: 'disjunction' })
  asChromium(() => {
    for (const d of days)
      for (const later of [0, 60_000, 41 * 60_000, 5 * 3_600_000, 86_400_000])
        assert.equal(
          g.dayTimeRange(d, d.getTime() + later),
          range.formatRange(d, d.getTime() + later),
          `range ${d.toISOString()} +${later}`,
        )
    for (const unit of ['minute', 'hour', 'day'] as const)
      for (const v of [0, -0, -1, -2, -3, -5, -21, -59, -1234, 1, 2, 7])
        assert.equal(g.relative(v, unit), rtf.format(v, unit), `relative ${v} ${unit}`)
    for (const names of [[], ['Ա'], ['Ա', 'Բ'], ['Ա', 'Բ', 'Գ'], ['Ա', 'Բ', 'Գ', 'Դ']]) {
      assert.equal(g.andList(names), and.format(names), `and ${names}`)
      assert.equal(g.orList(names), or.format(names), `or ${names}`)
    }
  })
  const units = new Intl.ListFormat(L, { type: 'unit', style: 'narrow' })
  const hour = new Intl.NumberFormat(L, { style: 'unit', unit: 'hour', unitDisplay: 'short' })
  const minute = new Intl.NumberFormat(L, { style: 'unit', unit: 'minute', unitDisplay: 'short' })
  const numbers = [
    0, 1, 2.6, 999, 1000, 1234, 9999, 10_000, 12_345.5, 850_000, 1_234_567, 3_400_000_000, 2_100_000_000_000, 0.004, 0.01, 4.8, 1234.5,
    12_345.67,
  ]
  const want2 = {
    count: numbers.map((n) => n.toLocaleString(L)),
    tenths: numbers.map((n) => n.toLocaleString(L, { minimumFractionDigits: 1, maximumFractionDigits: 1 })),
    size: numbers.map((n) => n.toLocaleString(L, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false })),
    compact: numbers.map((n) => n.toLocaleString(L, { notation: 'compact', maximumFractionDigits: 1 })),
    dollars: numbers.map((n) => n.toLocaleString(L, { style: 'currency', currency: 'USD' })),
    durations: [0, 1, 45, 60, 90, 135, 600].map((m) =>
      Math.floor(m / 60)
        ? m % 60
          ? units.format([hour.format(Math.floor(m / 60)), minute.format(m % 60)])
          : hour.format(m / 60)
        : minute.format(m),
    ),
  }
  const said = asChromium(() => ({
    count: numbers.map((n) => g.count(n)),
    tenths: numbers.map((n) => g.number(n, { min: 1, max: 1 })),
    size: numbers.map((n) => g.number(n, { min: 1, max: 1, grouping: false })),
    compact: numbers.map((n) => g.compact(n)),
    dollars: numbers.map((n) => g.dollars(n)),
    durations: [0, 1, 45, 60, 90, 135, 600].map((m) => g.duration(m)),
  }))
  assert.deepEqual(said, want2)
})

/* 11: `String.replace` reads `$&`, `$'` and `` $` `` in what it puts in, and a second pass reads a name as the pattern. */
test('a name is written as it is, whatever is in it', () => {
  const g = asChromium(() => grammarOf('hy', SPELLED))
  const said = asChromium(() => ({
    two: g.andList(['$& {1}', "$' $` $$"]),
    three: g.andList(['{1}', '{0} $1', 'Բ']),
    or: g.orList(['$$', '{0}']),
    money: g.dollars(4.8),
    plain: g.andList(['Ա', 'Բ', 'Գ']),
  }))
  assert.deepEqual(said, {
    two: "$& {1} և $' $` $$",
    three: '{1}, {0} $1 և Բ',
    or: '$$ կամ {0}',
    money: new Intl.NumberFormat(L, { style: 'currency', currency: 'USD' }).format(4.8),
    plain: 'Ա, Բ և Գ',
  })
})
