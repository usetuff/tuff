import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: 'Tarayıcılar bu tür görseli gösteremez. PNG, JPEG, GIF veya WebP kullanın.',
  gifTooBig: 'Hareketli bir GIF en fazla 2 MB olabilir.',
  cantRead: 'Bu görsel okunamadı. Başka bir dosya deneyin.',
}
