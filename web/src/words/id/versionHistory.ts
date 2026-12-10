import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'Histori versi',
  current: 'Versi saat ini',
  earliest: 'Versi tersimpan paling awal',
  restoredFrom: (n: number) => `Dipulihkan dari versi ${n}`,
  restore: 'Pulihkan versi ini',
  restoring: 'Memulihkan…',
  restored: 'Versi dipulihkan',
  couldNotRestore: 'Tidak dapat memulihkan versi ini. Coba lagi.',
  couldNotLoad: 'Tidak dapat memuat histori versi. Coba lagi.',
  empty: 'Belum ada versi sebelumnya. Versi disimpan saat dokumen diedit.',
  emptyBody: 'Versi ini kosong.',
}
