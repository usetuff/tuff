import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: 'Браузеры не показывают такие изображения. Используйте PNG, JPEG, GIF или WebP.',
  gifTooBig: 'Анимированный GIF — до 2 МБ.',
  cantRead: 'Не удалось прочитать изображение. Попробуйте другой файл.',
}
