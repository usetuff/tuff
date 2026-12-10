import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count, one } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Troppo grande per l’anteprima. Scaricalo per aprirlo.',
  failed: 'Non è possibile visualizzare l’anteprima di questo file. Scaricalo per aprirlo.',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `Prime ${count(shown)} righe` : `Prime ${count(shown)} di ${count(total)} righe`,
  firstColumns: (shown: number, total: number) => `prime ${count(shown)} di ${count(total)} colonne`,
  rows: (total: number) => (one(total) ? `${count(total)} riga` : `${count(total)} righe`),
  emptySheet: 'Questo foglio è vuoto.',
  sheets: 'Fogli',
  picturesLeftOut: 'Alcune immagini non vengono mostrate qui. Scarica il file per vederle.',
  emptyFile: 'Questo file è vuoto.',
}
