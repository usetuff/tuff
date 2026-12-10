import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList } from './grammar.js'

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) => (names.length > 3 ? `Membangunkan ${names.length} agen` : `Membangunkan ${andList(names)}`),
  untold: (names: readonly string[]) =>
    names.length > 3 ? `${names.length} agen tidak akan diberi tahu` : `${andList(names)} tidak akan diberi tahu`,
}
