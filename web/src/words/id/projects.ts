import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Belum ada proyek.',
  whatAProjectIs: 'Proyek menyimpan tugas, obrolan, dokumen, dan pengumumannya di satu tempat.',
  archive: 'Arsip',
  more: 'Lainnya',
  moveToBin: 'Pindahkan ke sampah',
  unarchive: 'Batalkan pengarsipan',
  restore: 'Pulihkan',
  deletePermanently: 'Hapus permanen',
  pressAgain: 'Tekan lagi',
  archivedOn: (day: string) => `diarsipkan ${day}`,
  deletedOn: (day: string, left: string) => `dihapus ${day} · ${left}`,
  lessThanADay: 'sisa kurang dari 1 hari',
  daysLeft: (n: number) => `sisa ${n} hari`,
}
