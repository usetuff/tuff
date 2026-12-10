import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: '在動態中尋找',
  all: '全部',
  noneMatch: (words: string) => `沒有符合「${words}」的動態。`,
  noneIn: (tab: string) => `${tab}中還沒有動態。`,
  emptyBody: '這個專案中發生的所有事都會顯示在這裡，包括誰在何時做的。',
  showMore: '顯示更多',
}
