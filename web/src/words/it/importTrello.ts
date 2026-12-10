import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count, one } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Esportazione di una bacheca Trello',
  where: 'In Trello, apri il menu della bacheca → Condividi → Esporta come JSON, poi scegli il file qui. Viene letto in questo browser.',
  choose: 'Scegli file',
  reading: 'Lettura…',
  notBoard: 'Non è un’esportazione di una bacheca Trello.',
  tooBig: 'Il file supera i 200 MB.',
  tooMany: 'La bacheca ha più di 20.000 schede.',
  board: (cards: number, comments: number) =>
    `${count(cards)} ${one(cards) ? 'scheda' : 'schede'}, ${count(comments)} ${one(comments) ? 'commento' : 'commenti'}`,
  archived: 'Importa le schede archiviate',
  archivedHint: (n: number) => `${count(n)} ${one(n) ? 'scheda archiviata va' : 'schede archiviate vanno'} in una lista chiamata Archived.`,
  loses:
    'I file caricati vengono nominati con un link alla scheda. I commenti più vecchi delle ultime 1.000 azioni di Trello restano in Trello.',
  hint: 'La bacheca diventa un progetto, con le sue liste, schede e i relativi numeri, etichette, date, checklist e commenti.',
  sending: (n: number, of: number) => `Importazione… ${count(n)} di ${count(of)}`,
  keepOpen: 'Tieni aperta questa pagina finché non finisce.',
}
