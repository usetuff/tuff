import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { LOCALE } from './grammar.js'

const n = (v: number) => v.toLocaleString(LOCALE)

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Trop volumineux pour l’aperçu. Téléchargez-le pour l’ouvrir.',
  failed: 'Impossible d’afficher l’aperçu. Téléchargez le fichier pour l’ouvrir.',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `${n(shown)} premières lignes` : `${n(shown)} premières lignes sur ${n(total)}`,
  firstColumns: (shown: number, total: number) => `${n(shown)} premières colonnes sur ${n(total)}`,
  rows: (total: number) => (total < 2 ? `${total} ligne` : `${n(total)} lignes`),
  emptySheet: 'Cette feuille est vide.',
  sheets: 'Feuilles',
  picturesLeftOut: 'Certaines images ne s’affichent pas ici. Téléchargez le fichier pour les voir.',
  emptyFile: 'Ce fichier est vide.',
}
