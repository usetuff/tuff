import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: 'Browser tidak dapat menampilkan jenis gambar ini. Gunakan PNG, JPEG, GIF, atau WebP.',
  gifTooBig: 'GIF animasi maksimal 2 MB.',
  cantRead: 'Tidak dapat membaca gambar ini. Coba file lain.',
}
