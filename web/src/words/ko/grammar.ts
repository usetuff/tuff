/* This language's counting, lists, numbers and durations, from Intl — `data/grammar.ts`. */
import { grammarOf } from '../../data/grammar.js'

export { onLinuxApp } from '../../data/grammar.js'
export const grammar = grammarOf('ko')
export const { LOCALE, one, plural, count, orList, andList, duration } = grammar

/*
 * A Korean particle changes with the sound a word ends on: 을 after a final
 * consonant (받침), 를 after a vowel — 작업을, 프로젝트를. A name put into a
 * sentence is somebody else's word, so the particle is chosen here, from the
 * word, rather than written into the line.
 *
 * A Hangul syllable says its own final consonant: (code − 0xAC00) % 28, nought
 * for none and 8 for ㄹ, which takes 로 rather than 으로. A digit is read as
 * Korean reads it (일, 이, 삼…). Anything else — a Latin name, an emoji —
 * cannot be read reliably (Slack is 슬랙, with a final consonant; Mark is 마크,
 * without), so it gets both, 을(를), as Korean software writes it.
 */

/** The final consonant of a word's last sound: 0 for none, 8 for ㄹ, another number for the rest; null when it cannot be told. */
export function batchim(word: string): number | null {
  const last = [...word.trim().replace(/[\s.,!?)\]}"'”’…]+$/u, '')].at(-1)
  if (!last) return null
  const code = last.codePointAt(0) ?? 0
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28
  /* 영 일 이 삼 사 오 육 칠 팔 구: ㅇ ㄹ - ㅁ - - ㄱ ㄹ ㄹ - */
  const digit = '0123456789'.indexOf(last)
  if (digit >= 0) return [21, 8, 0, 16, 0, 0, 1, 8, 8, 0][digit] ?? null
  return null
}

/** The particle pairs, as written after a final consonant and after a vowel. */
const PAIRS = {
  을: ['을', '를', '을(를)'],
  를: ['을', '를', '을(를)'],
  이: ['이', '가', '이(가)'],
  가: ['이', '가', '이(가)'],
  은: ['은', '는', '은(는)'],
  는: ['은', '는', '은(는)'],
  과: ['과', '와', '과(와)'],
  와: ['과', '와', '과(와)'],
  으로: ['으로', '로', '(으)로'],
  로: ['으로', '로', '(으)로'],
  이에요: ['이에요', '예요', '(이)에요'],
  예요: ['이에요', '예요', '(이)에요'],
} as const

export type Particle = keyof typeof PAIRS

/**
 * The word with its particle: `josa('작업', '을')` is 작업을,
 * `josa('프로젝트', '을')` 프로젝트를, `josa('서울', '으로')` 서울로,
 * `josa('Sam', '이')` Sam이(가), `josa('Sam', '으로')` Sam(으)로. Either of a pair may be given.
 */
export function josa(word: string, particle: Particle): string {
  const [consonant, vowel, unknown] = PAIRS[particle]
  const end = batchim(word)
  if (end === null) return `${word}${unknown}`
  /* ㄹ is said like a vowel before 로: 서울로, 7로. */
  if (consonant === '으로') return `${word}${end === 0 || end === 8 ? vowel : consonant}`
  return `${word}${end === 0 ? vowel : consonant}`
}
