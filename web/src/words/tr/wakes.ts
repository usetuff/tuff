import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList, count } from './grammar.js'

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) =>
    names.length > 3 ? `${count(names.length)} ajan uyandırılacak` : `Uyandırılacak: ${andList(names)}`,
  untold: (names: readonly string[]) =>
    names.length > 3 ? `${count(names.length)} ajana haber verilmeyecek` : `Haber verilmeyecek: ${andList(names)}`,
}
