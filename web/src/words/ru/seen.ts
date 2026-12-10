import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'
import { count } from './grammar.js'

/* Said of the people, not the thing — «Просмотрели» — so an announcement
   and a document read alike. */
export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => 'Просмотрели',
  notYet: (_k: SeenThing) => 'Ещё никто не просмотрел',
  seenByNames: (_k: SeenThing, names: string) => `Просмотрели: ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Ещё не просмотрели: ${names}`,
  everyone: (_k: SeenThing) => 'Просмотрели все',
  seenOf: (_k: SeenThing, n: number, of: number) => `Просмотрели: ${count(n)} из ${count(of)}`,
  two: (a: string, b: string) => `${a} и ${b}`,
  andMore: (names: string, n: number) => `${names} и ещё ${count(n)}`,
  you: ' · вы',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Просмотрели',
  seenOf: (n: number, of: number) => `Просмотрели: ${count(n)} из ${count(of)}`,
  everyone: 'Просмотрели все',
  notYet: 'Ещё никто не просмотрел',
  seen: 'Просмотрели',
  notYetPart: 'Ещё нет',
  more: (n: number) => `и ещё ${count(n)}`,
  agent: ' · агент',
}
