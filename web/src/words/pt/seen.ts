import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'
import { one } from './grammar.js'

export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => 'Visto por',
  notYet: (_k: SeenThing) => 'Ainda não visto',
  seenByNames: (_k: SeenThing, names: string) => `Visto por ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Ainda não visto por ${names}`,
  everyone: (_k: SeenThing) => 'Visto por todos',
  seenOf: (_k: SeenThing, n: number, of: number) => `Visto por ${n} de ${of}`,
  two: (a: string, b: string) => `${a} e ${b}`,
  andMore: (names: string, n: number) => `${names} e mais ${n} ${one(n) ? 'pessoa' : 'pessoas'}`,
  you: ' · você',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Visto por',
  seenOf: (n: number, of: number) => `Visto por ${n} de ${of}`,
  everyone: 'Visto por todos',
  notYet: 'Ainda não visto',
  seen: 'Visto',
  notYetPart: 'Ainda não',
  more: (n: number) => `e mais ${n}`,
  agent: ' · agente',
}
