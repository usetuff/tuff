import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Saluran kosong',
  nobody: 'Tidak ada orang di saluran ini',
  open: 'Buka untuk proyek',
  remove: 'Hapus',
  reveals: (project: string) => `Semua orang di ${project} akan melihat pesan dan file saluran ini.`,
  cancel: 'Batal',
  failed: 'Tidak dapat mengubah saluran. Coba lagi.',
}
