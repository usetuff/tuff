import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: 'Чати',
  start: 'Новий чат',
  left: 'Ті, хто пішов',
  leftAbout: 'Їх прибрали з робочого простору або вони видалили свій акаунт. Ці чати й надалі можна читати.',
  direct: 'Особисті',
  unread: 'Непрочитані',
  markAllRead: 'Позначити все як прочитане',
  noUnread: 'Непрочитаних повідомлень немає',
}
