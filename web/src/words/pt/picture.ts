import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: 'Os navegadores não exibem este tipo de imagem. Use PNG, JPEG, GIF ou WebP.',
  gifTooBig: 'Um GIF animado pode ter até 2 MB.',
  cantRead: 'Não foi possível ler esta imagem. Tente outro arquivo.',
}
