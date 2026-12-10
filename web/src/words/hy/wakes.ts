import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList } from './grammar.js'

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) => (names.length > 3 ? `Կարթնացնի ${names.length} գործակալի` : `Կարթնացնի՝ ${andList(names)}`),
  untold: (names: readonly string[]) =>
    names.length > 3 ? `${names.length} գործակալ ծանուցում չի ստանա` : `Ծանուցում չի ստանա՝ ${andList(names)}`,
}
