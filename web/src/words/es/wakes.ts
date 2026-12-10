import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList } from './grammar.js'

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) => (names.length > 3 ? `Despierta a ${names.length} agentes` : `Despierta a ${andList(names)}`),
  untold: (names: readonly string[]) =>
    names.length > 3
      ? `${names.length} agentes no recibirán aviso`
      : names.length === 1
        ? `${names[0]} no recibirá aviso`
        : `${andList(names)} no recibirán aviso`,
}
