import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Найти в активности',
  all: 'Все',
  noneMatch: (words: string) => `По запросу «${words}» активности нет.`,
  noneIn: (tab: string) => `В разделе «${tab}» активности пока нет.`,
  emptyBody: 'Здесь появляется всё, что происходит в проекте: кто и когда это сделал.',
  showMore: 'Показать ещё',
}
