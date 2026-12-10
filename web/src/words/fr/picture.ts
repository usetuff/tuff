import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: 'Les navigateurs ne peuvent pas afficher ce type d’image. Utilisez un PNG, JPEG, GIF ou WebP.',
  gifTooBig: 'Un GIF animé peut faire jusqu’à 2 Mo.',
  cantRead: 'Impossible de lire cette image. Essayez un autre fichier.',
}
