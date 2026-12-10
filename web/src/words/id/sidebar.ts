import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Langsung',
  chat: 'Obrolan',
  moreProjects: (n: number) => `${n} proyek lainnya`,
  moreChats: (n: number) => `${n} obrolan lainnya`,
  showInList: 'Tampilkan di daftar',
  hide: 'Sembunyikan',
  hidden: 'Tersembunyi',
  leaveChannel: 'Keluar dari saluran',
  leaveName: (room: string) => `Keluar dari #${room}?`,
  leaveChosen: (room: string) => `Anda tidak akan melihat #${room} lagi. Orang di saluran itu dapat menambahkan Anda kembali.`,
  leaveOpen: (room: string) =>
    `#${room} tetap terbuka untuk semua orang di proyek. Saluran ini pindah ke Obrolan lainnya, dan Anda hanya diberi tahu saat seseorang menyebut Anda.`,
  leave: 'Keluar',
  leaving: 'Keluar…',
  cancel: 'Batal',
  couldntLeave: 'Tidak dapat keluar. Coba lagi.',
  showLess: 'Tampilkan lebih sedikit',
}
