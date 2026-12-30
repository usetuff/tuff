import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Precedente',
  next: 'Successivo',
  markUp: 'Disegna',
  arrow: 'Freccia',
  box: 'Riquadro',
  pen: 'Penna',
  addToReply: 'Aggiungi alla risposta',
  markFailed: 'Non è stato possibile preparare l’immagine. Riprova.',
  gone: (name: string) => `${name} — non più disponibile`,
  privatePicture: 'Immagine non disponibile',
  offline: (name: string) => `${name} — non disponibile offline`,
  downloadName: (name: string) => `Scarica ${name}`,
  download: 'Scarica',
  file: 'File',
  couldNotShow: 'Impossibile mostrarlo.',
  attachments: (n: number) => (one(n) ? `${n} allegato` : `${n} allegati`),
  downloadAll: 'Scarica tutto',
  open: 'Apri',
}
