import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: 'Los navegadores no pueden mostrar este tipo de imagen. Usa un PNG, JPEG, GIF o WebP.',
  gifTooBig: 'Un GIF animado puede ocupar hasta 2 MB.',
  cantRead: 'No se pudo leer esta imagen. Prueba con otro archivo.',
}
