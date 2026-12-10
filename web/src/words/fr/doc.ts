import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Précédent',
  next: 'Suivant',
  gone: (name: string) => `${name} n’est plus disponible`,
  privatePicture: 'Image indisponible',
  offline: (name: string) => `${name} n’est pas disponible hors ligne`,
  downloadName: (name: string) => `Télécharger ${name}`,
  download: 'Télécharger',
  file: 'Fichier',
  couldNotShow: 'Impossible d’afficher ce contenu.',
  attachments: (n: number) => (one(n) ? `${n} pièce jointe` : `${n} pièces jointes`),
  downloadAll: 'Tout télécharger',
  open: 'Ouvrir',
}
