import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'
import { one } from './grammar.js'

/* An announcement (annuncio) and a document (documento) are both masculine: one form for both. */
export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => 'Visto da',
  notYet: (_k: SeenThing) => 'Non ancora visto',
  seenByNames: (_k: SeenThing, names: string) => `Visto da ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Non ancora visto da: ${names}`,
  everyone: (_k: SeenThing) => 'Visto da tutti',
  seenOf: (_k: SeenThing, n: number, of: number) => `Visto da ${n} su ${of}`,
  two: (a: string, b: string) => `${a} e ${b}`,
  andMore: (names: string, n: number) => `${names} e ${one(n) ? 'un’altra persona' : `altre ${n} persone`}`,
  you: ' · tu',
}

/* A message (messaggio) is masculine. */
export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Visto da',
  seenOf: (n: number, of: number) => `Visto da ${n} su ${of}`,
  everyone: 'Visto da tutti',
  notYet: 'Non ancora visto',
  seen: 'Visto',
  notYetPart: 'Non ancora',
  more: (n: number) => `e altri ${n}`,
  agent: ' · agente',
}
