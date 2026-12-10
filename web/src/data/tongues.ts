/**
 * The languages the product can speak, and which of them it does —
 * `docs/specs/languages.md`.
 *
 * A leaf: it imports nothing, so a language's own words (`words/<code>/`)
 * can read it while `data/words.ts` is still waiting for them.
 */

/**
 * Every language there is a place for, by the code it is kept and sent as —
 * `app_user.language`, `x-tongue`, the `tongue` cookie, `localStorage`.
 * Two letters, and the two Chinese by their region, because that is what
 * people say when they pick one: Simplified as it is written in mainland
 * China, Traditional as in Taiwan.
 */
export const TONGUE_CODES = ['en', 'fr', 'pt', 'es', 'it', 'ru', 'uk', 'tr', 'id', 'ko', 'zh-CN', 'zh-TW'] as const
export type Tongue = (typeof TONGUE_CODES)[number]

/**
 * The languages whose words are not written yet. Not offered in Account →
 * Language, never heard from a machine, and allowed to be missing words by
 * `web/test/languages.test.ts`. A language leaves this list in the commit
 * that writes its last word.
 */
export const UNWRITTEN: readonly Tongue[] = ['it', 'ru', 'uk', 'tr', 'id', 'ko', 'zh-CN', 'zh-TW']

/**
 * The languages heard from the browser or the system — answered in, for
 * somebody who never chose. The rest are spoken only to whoever picks them
 * in Account → Language, until a native speaker has read them.
 */
export const HEARD: readonly Tongue[] = ['en', 'fr', 'es']

/** Whether a language is written, and so offered. */
export const written = (t: Tongue): boolean => !UNWRITTEN.includes(t)

/** What each language calls itself, in the order Account → Language offers them. */
export const SELF_NAMES: Record<Tongue, string> = {
  en: 'English',
  fr: 'Français',
  pt: 'Português (Brasil)',
  es: 'Español',
  it: 'Italiano',
  ru: 'Русский',
  uk: 'Українська',
  tr: 'Türkçe',
  id: 'Bahasa Indonesia',
  ko: '한국어',
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
}

/**
 * The locale a language writes dates, numbers and hours in, for `Intl`.
 * British English, not the machine's: the product has always written
 * "3 Mar". Spanish is Spain's, as the itsaplan catalogue it is drawn
 * from is (`es-ES`).
 */
export const LOCALES: Record<Tongue, string> = {
  en: 'en-GB',
  fr: 'fr-FR',
  pt: 'pt-BR',
  es: 'es-ES',
  it: 'it-IT',
  ru: 'ru-RU',
  uk: 'uk-UA',
  tr: 'tr-TR',
  id: 'id-ID',
  ko: 'ko-KR',
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
}

/**
 * A language as `<html lang>`, `hreflang` and a feed name it. Its code,
 * except Portuguese, which is kept as `pt` and is Brazil's. The Chinese
 * keep their region: a browser chooses its Chinese face by it.
 */
export const HTML_LANGS: Record<Tongue, string> = {
  ...(Object.fromEntries(TONGUE_CODES.map((t) => [t, t])) as Record<Tongue, string>),
  pt: 'pt-BR',
}

/**
 * A language tag as somebody's machine says it — `es-419`, `zh-Hant-HK`,
 * `pt_PT` — as one of ours, or null for one there is no place for.
 *
 * By the language alone, as the web always read a browser: a product with
 * one Spanish does not need to know which. Except Chinese, which is two
 * languages to its reader: Traditional for Taiwan, Hong Kong, Macau and
 * anything that says `Hant`, Simplified for the rest.
 */
export function tongueOf(tag: unknown): Tongue | null {
  if (typeof tag !== 'string') return null
  const parts = tag.trim().replace(/_/g, '-').toLowerCase().split('-')
  const lang = parts[0]
  if (lang === 'zh') return parts.some((p) => p === 'hant' || p === 'tw' || p === 'hk' || p === 'mo') ? 'zh-TW' : 'zh-CN'
  return (TONGUE_CODES as readonly string[]).includes(lang ?? '') ? (lang as Tongue) : null
}
