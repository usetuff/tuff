import { say } from '../data/words.js'

/* Names said as one list: "A", "A and B", "A, B and C". */
const list = (names: readonly string[], and: string) =>
  names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`

/** Under a line to write on, who sending it wakes. */
export const WAKES = say('wakes', 'WAKES', {
  wakes: (names: readonly string[]) => (names.length > 3 ? `Wakes ${names.length} agents` : `Wakes ${list(names, 'and')}`),
  /* As the @ menu says it: "Won’t be told". */
  untold: (names: readonly string[]) => (names.length > 3 ? `${names.length} agents won’t be told` : `${list(names, 'and')} won’t be told`),
})
