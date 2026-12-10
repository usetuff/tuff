import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'

/* Nothing in Armenian agrees with the thing seen: one form for all. */
export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => 'Դիտել են',
  notYet: (_k: SeenThing) => 'Դեռ չեն դիտել',
  seenByNames: (_k: SeenThing, names: string) => `Դիտել են՝ ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Դեռ չեն դիտել՝ ${names}`,
  everyone: (_k: SeenThing) => 'Դիտել են բոլորը',
  seenOf: (_k: SeenThing, n: number, of: number) => `Դիտել են ${n}-ը՝ ${of}-ից`,
  two: (a: string, b: string) => `${a} և ${b}`,
  andMore: (names: string, n: number) => `${names} և ևս ${n} հոգի`,
  you: ' · Դուք',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: 'Դիտել են',
  seenOf: (n: number, of: number) => `Դիտել են ${n}-ը՝ ${of}-ից`,
  everyone: 'Դիտել են բոլորը',
  notYet: 'Դեռ չեն դիտել',
  seen: 'Դիտված',
  notYetPart: 'Դեռ ոչ',
  more: (n: number) => `և ևս ${n}`,
  agent: ' · գործակալ',
}
