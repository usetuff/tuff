import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: 'I browser non possono mostrare questo tipo di immagine. Usa un PNG, JPEG, GIF o WebP.',
  gifTooBig: 'Una GIF animata può arrivare a 2 MB.',
  cantRead: 'Impossibile leggere questa immagine. Prova con un altro file.',
}
