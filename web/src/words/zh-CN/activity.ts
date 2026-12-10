import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: '在动态中查找',
  all: '全部',
  noneMatch: (words: string) => `没有与“${words}”匹配的动态。`,
  noneIn: (tab: string) => `${tab}中暂无动态。`,
  emptyBody: '这个项目中发生的一切都会显示在这里，包括谁在什么时候做的。',
  showMore: '显示更多',
}
