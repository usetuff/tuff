import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'
import { one } from './grammar.js'

const fem = (k: SeenThing) => (k === 'post' ? 'e' : '')

export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (k: SeenThing) => `Vu${fem(k)} par`,
  notYet: (k: SeenThing) => `Pas encore vu${fem(k)}`,
  seenByNames: (k: SeenThing, names: string) => `Vu${fem(k)} par ${names}`,
  notYetNames: (k: SeenThing, names: string) => `Pas encore vu${fem(k)} par ${names}`,
  everyone: (k: SeenThing) => `Vu${fem(k)} par tout le monde`,
  seenOf: (k: SeenThing, n: number, of: number) => `Vu${fem(k)} par ${n} sur ${of}`,
  two: (a: string, b: string) => `${a} et ${b}`,
  andMore: (names: string, n: number) => `${names} et ${n} ${one(n) ? 'autre' : 'autres'}`,
  you: ' · vous',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Vu par',
  seenOf: (n: number, of: number) => `Vu par ${n} sur ${of}`,
  everyone: 'Vu par tout le monde',
  notYet: 'Pas encore vu',
  seen: 'Vu',
  notYetPart: 'Pas encore',
  more: (n: number) => `et ${n} de plus`,
  agent: ' · agent',
}
