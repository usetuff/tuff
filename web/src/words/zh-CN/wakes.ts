import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList } from './grammar.js'

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) => (names.length > 3 ? `将唤醒 ${names.length} 个智能体` : `将唤醒 ${andList(names)}`),
  untold: (names: readonly string[]) => (names.length > 3 ? `${names.length} 个智能体不会收到通知` : `${andList(names)} 不会收到通知`),
}
