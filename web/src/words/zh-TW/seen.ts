import type * as en from '../seen.js'
import type { Words } from '../../data/words.js'
import type { SeenThing } from '../seen.js'

export const SEEN: Words<typeof en.SEEN> = {
  seenBy: (_k: SeenThing) => '已讀',
  notYet: (_k: SeenThing) => '還沒有人查看',
  seenByNames: (_k: SeenThing, names: string) => `${names} 已讀`,
  notYetNames: (_k: SeenThing, names: string) => `未讀：${names}`,
  everyone: (_k: SeenThing) => '所有人已讀',
  seenOf: (_k: SeenThing, n: number, of: number) => `${of} 人中有 ${n} 人已讀`,
  two: (a: string, b: string) => `${a}和${b}`,
  andMore: (names: string, n: number) => `${names}和另外 ${n} 人`,
  you: ' · 你',
}

export const MESSAGE_SEEN: Words<typeof en.MESSAGE_SEEN> = {
  seenBy: '已讀',
  seenOf: (n: number, of: number) => `${of} 人中有 ${n} 人已讀`,
  everyone: '所有人已讀',
  notYet: '還沒有人查看',
  seen: '已讀',
  notYetPart: '未讀',
  more: (n: number) => `還有 ${n} 人`,
  agent: ' · 代理程式',
}
