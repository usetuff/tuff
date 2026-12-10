import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'
import { one } from './grammar.js'

/* An announcement (anuncio) and a document (documento) are both masculine: one form for both. */
export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => 'Visto por',
  notYet: (_k: SeenThing) => 'Aún no visto',
  seenByNames: (_k: SeenThing, names: string) => `Visto por ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Aún no lo han visto: ${names}`,
  everyone: (_k: SeenThing) => 'Visto por todos',
  seenOf: (_k: SeenThing, n: number, of: number) => `Visto por ${n} de ${of}`,
  two: (a: string, b: string) => `${a} y ${b}`,
  andMore: (names: string, n: number) => `${names} y ${n} ${one(n) ? 'persona más' : 'personas más'}`,
  you: ' · tú',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Visto por',
  seenOf: (n: number, of: number) => `Visto por ${n} de ${of}`,
  everyone: 'Visto por todos',
  notYet: 'Aún no visto',
  seen: 'Visto',
  notYetPart: 'Aún no',
  more: (n: number) => `y ${n} más`,
  agent: ' · agente',
}
