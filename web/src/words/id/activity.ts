import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Cari di aktivitas',
  all: 'Semua',
  noneMatch: (words: string) => `Tidak ada aktivitas yang cocok dengan “${words}”.`,
  noneIn: (tab: string) => `Belum ada aktivitas di ${tab}.`,
  emptyBody: 'Semua yang terjadi di proyek ini muncul di sini, beserta siapa yang melakukannya dan kapan.',
  showMore: 'Tampilkan lainnya',
}
