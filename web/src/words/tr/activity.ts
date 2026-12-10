import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Akışta ara',
  all: 'Tümü',
  noneMatch: (words: string) => `Akışta “${words}” ile eşleşen bir şey yok.`,
  noneIn: (tab: string) => `${tab} bölümünde henüz bir şey olmadı.`,
  emptyBody: 'Bu projede olan her şey, kimin yaptığı ve ne zaman yaptığıyla burada görünür.',
  showMore: 'Daha fazla göster',
}
