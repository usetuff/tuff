import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'

/* Names said as one list: "A", "A and B", "A, B and C". */
const list = (names: readonly string[], and: string) =>
  names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) => (names.length > 3 ? `Réveille ${names.length} agents` : `Réveille ${list(names, 'et')}`),
  untold: (names: readonly string[]) =>
    names.length > 3
      ? `${names.length} agents ne seront pas prévenus`
      : names.length === 1
        ? `${names[0]} ne sera pas prévenu`
        : `${list(names, 'et')} ne seront pas prévenus`,
}
