import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Teruskan',
  head: 'Teruskan pesan',
  find: 'Kanal atau orang',
  channels: 'Kanal',
  people: 'Orang',
  nothing: 'Tidak ada yang bernama itu.',
  note: 'Tambahkan catatan',
  closed: 'Pesan ini berasal dari percakapan pribadi.',
  oneWillRead: (who: string) => `${who} akan bisa membaca pesan ini dan membuka filenya.`,
  oneWillReadOnly: (who: string) => `${who} akan bisa membaca pesan ini.`,
  everyoneWillRead: (where: string) => `Semua orang di ${where} akan bisa membaca pesan ini dan membuka filenya.`,
  everyoneWillReadOnly: (where: string) => `Semua orang di ${where} akan bisa membaca pesan ini.`,
  sent: (where: string) => `Diteruskan ke ${where}`,
  forwarded: 'Diteruskan',
  from: (where: string) => `Dari ${where}`,
  fromDirect: 'Dari pesan langsung',
  full: 'Penyimpanan ruang kerja ini sudah penuh, jadi filenya tidak bisa dikirim.',
  failed: 'Pesan tidak bisa diteruskan. Coba lagi.',
}
