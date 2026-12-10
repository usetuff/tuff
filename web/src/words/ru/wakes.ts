import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList, count, plural } from './grammar.js'

/** «4 агента», «5 агентов». */
const agents = (n: number) => `${count(n)} ${plural(n, { one: 'агент', few: 'агента', many: 'агентов', other: 'агента' })}`

/* The names after a colon, so none of them has to be declined. */
export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) => `Разбудит: ${names.length > 3 ? agents(names.length) : andList(names)}`,
  untold: (names: readonly string[]) => `Не получат уведомления: ${names.length > 3 ? agents(names.length) : andList(names)}`,
}
