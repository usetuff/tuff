import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Sebelumnya',
  next: 'Berikutnya',
  markUp: 'Gambar di atasnya',
  arrow: 'Panah',
  box: 'Kotak',
  pen: 'Pena',
  addToReply: 'Tambahkan ke balasan',
  markFailed: 'Gambar tidak dapat disiapkan. Coba lagi.',
  gone: (name: string) => `${name} — tidak lagi tersedia`,
  privatePicture: 'Gambar tidak tersedia',
  offline: (name: string) => `${name} — tidak tersedia saat offline`,
  downloadName: (name: string) => `Unduh ${name}`,
  download: 'Unduh',
  file: 'File',
  couldNotShow: 'Ini tidak dapat ditampilkan.',
  attachments: (n: number) => `${n} lampiran`,
  downloadAll: 'Unduh semua',
  open: 'Buka',
}
