import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList } from './grammar.js'

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) => (names.length > 3 ? `將喚醒 ${names.length} 個代理程式` : `將喚醒 ${andList(names)}`),
  untold: (names: readonly string[]) => (names.length > 3 ? `${names.length} 個代理程式不會收到通知` : `${andList(names)} 不會收到通知`),
}
