import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Որոնել ակտիվության մեջ',
  all: 'Բոլորը',
  noneMatch: (words: string) => `«${words}» հարցմանը համապատասխանող ակտիվություն չկա։`,
  noneIn: (tab: string) => `Ակտիվություն դեռ չկա՝ ${tab}։`,
  emptyBody: 'Այստեղ երևում է այն ամենը, ինչ տեղի է ունենում այս նախագծում՝ ով և երբ է արել։',
  showMore: 'Ցույց տալ ավելին',
}
