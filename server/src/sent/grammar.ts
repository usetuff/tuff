import { LOCALES, type Tongue } from '../words.js'

/**
 * Counting, for the words a language file writes — the web's `grammar.ts`,
 * the little of it a letter needs. Node has full ICU, Armenian included,
 * so nothing is spelled by hand here.
 */

const rules = new Map<Tongue, Intl.PluralRules>()
const ruleOf = (language: Tongue) => {
  let r = rules.get(language)
  if (!r) rules.set(language, (r = new Intl.PluralRules(LOCALES[language])))
  return r
}

/**
 * Whether `n` takes the singular: English only one; French and Brazilian
 * Portuguese nought and one, as they always counted here; every other
 * language by CLDR's `one`.
 */
export const one = (n: number, language: Tongue): boolean =>
  language === 'en' ? n === 1 : language === 'fr' || language === 'pt' ? Math.abs(n) < 2 : ruleOf(language).select(n) === 'one'

/**
 * The form a counted word takes, by CLDR's category — Russian and
 * Ukrainian have one for 1 and 21, a few for 2 to 4, many for 5 to 20.
 * A form a language does not have falls back to `other`.
 */
export function plural(n: number, language: Tongue, forms: { one?: string; few?: string; many?: string; other: string }): string {
  const kind = ruleOf(language).select(n) as 'zero' | 'one' | 'two' | 'few' | 'many' | 'other'
  return (kind === 'one' || kind === 'few' || kind === 'many' ? forms[kind] : undefined) ?? forms.other
}
