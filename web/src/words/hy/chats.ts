import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: 'Չատեր',
  start: 'Նոր չատ',
  left: 'Մարդիկ, ովքեր հեռացել են',
  leftAbout: 'Նրանց հեռացրել են աշխատանքային տարածքից, կամ նրանք ջնջել են իրենց հաշիվը։ Այս չատերը դեռ կարող եք կարդալ։',
  direct: 'Անձնական հաղորդագրություն',
  unread: 'Չկարդացված',
  markAllRead: 'Նշել բոլորը որպես կարդացված',
  noUnread: 'Չկարդացված հաղորդագրություններ չկան',
}
