import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: 'Sohbetler',
  start: 'Yeni sohbet',
  left: 'Ayrılan kişiler',
  leftAbout: 'Çalışma alanından çıkarıldılar veya hesaplarını sildiler. Bu sohbetleri yine de okuyabilirsiniz.',
  direct: 'Doğrudan',
  unread: 'Okunmamış',
  markAllRead: 'Tümünü okundu olarak işaretle',
  noUnread: 'Okunmamış mesaj yok',
}
