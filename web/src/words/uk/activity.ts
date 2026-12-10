import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Знайти в активності',
  all: 'Усе',
  noneMatch: (words: string) => `Немає активності за запитом «${words}».`,
  noneIn: (tab: string) => `Розділ «${tab}»: активності поки немає.`,
  emptyBody: 'Тут з’являється все, що відбувається в цьому проєкті: хто це зробив і коли.',
  showMore: 'Показати більше',
}
