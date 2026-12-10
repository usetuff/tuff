import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'
import { count, plural } from './grammar.js'

/* Said of the people who looked (Переглянули), so nothing agrees with the thing they looked at. */
export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => 'Переглянули',
  notYet: (_k: SeenThing) => 'Ще ніхто не переглянув',
  seenByNames: (_k: SeenThing, names: string) => `Переглянули: ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Ще не переглянули: ${names}`,
  everyone: (_k: SeenThing) => 'Переглянули всі',
  seenOf: (_k: SeenThing, n: number, of: number) => `Переглянули ${count(n)} з ${count(of)}`,
  two: (a: string, b: string) => `${a} і ${b}`,
  andMore: (names: string, n: number) =>
    `${names} і ще ${count(n)} ${plural(n, { one: 'особа', few: 'особи', many: 'осіб', other: 'особи' })}`,
  you: ' · ви',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Переглянули',
  seenOf: (n: number, of: number) => `Переглянули ${count(n)} з ${count(of)}`,
  everyone: 'Переглянули всі',
  notYet: 'Ще ніхто не переглянув',
  seen: 'Переглянули',
  notYetPart: 'Ще не переглянули',
  more: (n: number) => `і ще ${count(n)}`,
  agent: ' · агент',
}
