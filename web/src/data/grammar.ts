import { LOCALES, type Tongue } from './tongues.js'

/**
 * What every language's words lean on: counting, lists, numbers, durations —
 * `docs/specs/languages.md`, "Grammar". Each from `Intl`, in the language's
 * own locale, so no language writes its own rule for a plural or a list.
 *
 * A leaf, like `tongues.ts`: a language's words read it while
 * `data/words.ts` is still waiting for them, and anything that reaches
 * `data/words.ts` from here would wait for itself.
 */

/** The forms a counted word takes, by CLDR's categories; `other` always. */
export type Forms<T = string> = { zero?: T; one?: T; two?: T; few?: T; many?: T; other: T }

export function grammarOf(tongue: Tongue) {
  const LOCALE = LOCALES[tongue]
  const rules = new Intl.PluralRules(LOCALE)
  const either = new Intl.ListFormat(LOCALE, { type: 'disjunction' })
  const every = new Intl.ListFormat(LOCALE, { type: 'conjunction' })
  const units = new Intl.ListFormat(LOCALE, { type: 'unit', style: 'narrow' })
  const hour = new Intl.NumberFormat(LOCALE, { style: 'unit', unit: 'hour', unitDisplay: 'short' })
  const minute = new Intl.NumberFormat(LOCALE, { style: 'unit', unit: 'minute', unitDisplay: 'short' })
  const number = new Intl.NumberFormat(LOCALE)
  return {
    LOCALE,
    /**
     * Whether a count takes the singular: English one only; French and
     * Portuguese nothing and one; Chinese, Korean and Indonesian never.
     */
    one: (n: number): boolean => rules.select(n) === 'one',
    /**
     * The form a count takes, for a language with more than two:
     * `plural(n, { one: 'задача', few: 'задачи', many: 'задач', other: 'задачи' })`.
     * A category the language has and the forms leave out reads `other`.
     */
    plural: <T>(n: number, forms: Forms<T>): T => forms[rules.select(n)] ?? forms.other,
    /** A number as the reader writes it: 1,204 · 1 204 · 1.204. */
    count: (n: number): string => number.format(n),
    /** `A, B or C` in the language's own words and commas. */
    orList: (names: readonly string[]): string => either.format(names),
    /** `A, B and C`. */
    andList: (names: readonly string[]): string => every.format(names),
    /** `1 h 30 min`, `45 min`, `2 h` — the locale's short units, as a duration is written there. */
    duration: (minutes: number): string => {
      const h = Math.floor(minutes / 60)
      const m = minutes % 60
      if (!h) return minute.format(m)
      return m ? units.format([hour.format(h), minute.format(m)]) : hour.format(h)
    },
  }
}

export type Grammar = ReturnType<typeof grammarOf>

/**
 * Whether the page is Tuff's desktop app on Linux, as its bridge says:
 * there the app's words say this computer where the Mac's say this Mac.
 * Read once, as the words are; the
 * bridge is in the window before the page's first script runs.
 */
export const onLinuxApp = (): boolean =>
  typeof window !== 'undefined' && (window as Window & { tuffDesktop?: { platform?: unknown } }).tuffDesktop?.platform === 'linux'
