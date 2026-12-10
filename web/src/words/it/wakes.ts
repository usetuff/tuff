import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList } from './grammar.js'

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) => (names.length > 3 ? `Attiva ${names.length} agenti` : `Attiva ${andList(names)}`),
  untold: (names: readonly string[]) =>
    names.length > 3
      ? `${names.length} agenti non riceveranno avviso`
      : names.length === 1
        ? `${names[0]} non riceverà avviso`
        : `${andList(names)} non riceveranno avviso`,
}
