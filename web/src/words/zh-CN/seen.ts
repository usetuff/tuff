import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'

export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => '已读',
  notYet: (_k: SeenThing) => '尚未有人查看',
  seenByNames: (_k: SeenThing, names: string) => `${names} 已读`,
  notYetNames: (_k: SeenThing, names: string) => `未读：${names}`,
  everyone: (_k: SeenThing) => '所有人已读',
  seenOf: (_k: SeenThing, n: number, of: number) => `${of} 人中 ${n} 人已读`,
  two: (a: string, b: string) => `${a}和${b}`,
  andMore: (names: string, n: number) => `${names}和另外 ${n} 人`,
  you: ' · 你',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: '已读',
  seenOf: (n: number, of: number) => `${of} 人中 ${n} 人已读`,
  everyone: '所有人已读',
  notYet: '尚未有人查看',
  seen: '已读',
  notYetPart: '未读',
  more: (n: number) => `还有 ${n} 人`,
  agent: ' · 智能体',
}
