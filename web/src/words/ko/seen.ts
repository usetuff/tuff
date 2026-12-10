import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'

export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => '읽은 사람',
  notYet: (_k: SeenThing) => '아직 읽은 사람 없음',
  seenByNames: (_k: SeenThing, names: string) => `읽음: ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `아직 안 읽음: ${names}`,
  everyone: (_k: SeenThing) => '모두 읽음',
  seenOf: (_k: SeenThing, n: number, of: number) => `${of}명 중 ${n}명 읽음`,
  two: (a: string, b: string) => `${a}, ${b}`,
  andMore: (names: string, n: number) => `${names} 외 ${n}명`,
  you: ' · 나',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: '읽은 사람',
  seenOf: (n: number, of: number) => `${of}명 중 ${n}명 읽음`,
  everyone: '모두 읽음',
  notYet: '아직 읽은 사람 없음',
  seen: '읽음',
  notYetPart: '안 읽음',
  more: (n: number) => `외 ${n}명`,
  agent: ' · 에이전트',
}
