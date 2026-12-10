import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList, count, plural } from './grammar.js'

/* The names after a colon, so none of them has to be declined. */
export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) =>
    names.length > 3
      ? `Розбудить ${count(names.length)} ${plural(names.length, { one: 'агента', few: 'агенти', many: 'агентів', other: 'агента' })}`
      : `Розбудить: ${andList(names)}`,
  untold: (names: readonly string[]) =>
    names.length > 3
      ? `${count(names.length)} ${plural(names.length, { one: 'агент не отримає', few: 'агенти не отримають', many: 'агентів не отримають', other: 'агента не отримають' })} сповіщення`
      : `${plural(names.length, { one: 'Не отримає', other: 'Не отримають' })} сповіщення: ${andList(names)}`,
}
