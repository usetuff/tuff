import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: 'Obrolan',
  start: 'Obrolan baru',
  left: 'Orang yang sudah keluar',
  leftAbout: 'Mereka dikeluarkan dari ruang kerja atau menghapus akunnya. Anda masih dapat membaca obrolan ini.',
  direct: 'Langsung',
  unread: 'Belum dibaca',
  markAllRead: 'Tandai semua sudah dibaca',
  noUnread: 'Tidak ada pesan yang belum dibaca',
}
