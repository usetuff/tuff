import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Buka catatan waktu',
  back: 'Pengaturan',
  title: 'Catatan waktu',
  when: 'Tanggal',
  thisWeek: 'Minggu ini',
  lastWeek: 'Minggu lalu',
  thisMonth: 'Bulan ini',
  lastMonth: 'Bulan lalu',
  custom: 'Kustom',
  from: 'Dari',
  to: 'Sampai',
  total: 'Total',
  people: 'Orang',
  everyone: 'Semua orang',
  noTask: 'Tanpa tugas',
  deletedTask: 'Tugas yang dihapus',
  someone: 'Seseorang',
  nothing: 'Tidak ada waktu yang dicatat pada tanggal ini.',
  nothingTheirs: (name: string) => `${name} tidak mencatat waktu pada tanggal ini.`,
  more: 'Tampilkan lainnya',
  couldNotLoad: 'Tidak dapat memuat catatan waktu. Coba lagi.',
  onlyTheirs: (name: string) => `Tampilkan waktu ${name} saja`,
}
