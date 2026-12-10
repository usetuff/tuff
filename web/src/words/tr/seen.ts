import type * as en from '../seen.js'
import type { SeenThing } from '../seen.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

/* Nothing agrees in Turkish: one form for an announcement and a document. */
export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => 'Görenler',
  notYet: (_k: SeenThing) => 'Henüz görülmedi',
  seenByNames: (_k: SeenThing, names: string) => `Görenler: ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Henüz görmeyenler: ${names}`,
  everyone: (_k: SeenThing) => 'Herkes gördü',
  seenOf: (_k: SeenThing, n: number, of: number) => `${count(of)} kişiden ${count(n)} kişi gördü`,
  two: (a: string, b: string) => `${a} ve ${b}`,
  andMore: (names: string, n: number) => `${names} ve ${count(n)} kişi daha`,
  you: ' · siz',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Görenler',
  seenOf: (n: number, of: number) => `${count(of)} kişiden ${count(n)} kişi gördü`,
  everyone: 'Herkes gördü',
  notYet: 'Henüz görülmedi',
  seen: 'Görüldü',
  notYetPart: 'Henüz değil',
  more: (n: number) => `ve ${count(n)} kişi daha`,
  agent: ' · ajan',
}
