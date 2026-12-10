import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: 'Браузери не можуть показати зображення такого типу. Використайте PNG, JPEG, GIF або WebP.',
  gifTooBig: 'Анімований GIF може бути до 2 МБ.',
  cantRead: 'Не вдалося прочитати це зображення. Спробуйте інший файл.',
}
