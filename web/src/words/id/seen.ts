import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'

/* No gender in Indonesian: one form for an announcement and a document. */
export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => 'Dilihat oleh',
  notYet: (_k: SeenThing) => 'Belum dilihat',
  seenByNames: (_k: SeenThing, names: string) => `Dilihat oleh ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Belum dilihat: ${names}`,
  everyone: (_k: SeenThing) => 'Dilihat oleh semua orang',
  seenOf: (_k: SeenThing, n: number, of: number) => `Dilihat oleh ${n} dari ${of}`,
  two: (a: string, b: string) => `${a} dan ${b}`,
  andMore: (names: string, n: number) => `${names} dan ${n} lainnya`,
  you: ' · Anda',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Dilihat oleh',
  seenOf: (n: number, of: number) => `Dilihat oleh ${n} dari ${of}`,
  everyone: 'Dilihat oleh semua orang',
  notYet: 'Belum dilihat',
  seen: 'Dilihat',
  notYetPart: 'Belum',
  more: (n: number) => `dan ${n} lainnya`,
  agent: ' · agen',
}
