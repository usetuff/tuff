/* This language's counting, lists, numbers and durations, from Intl — `data/grammar.ts`. */
import { grammarOf } from '../../data/grammar.js'

export { onLinuxApp, tight } from '../../data/grammar.js'
export const grammar = grammarOf('zh-TW')
export const { LOCALE, one, plural, count, orList, andList, duration } = grammar
