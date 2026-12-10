import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count, one } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Exportación de un tablero de Trello',
  where: 'En Trello, abre el menú del tablero → Compartir → Exportar como JSON, y elige aquí el archivo. Se lee en este navegador.',
  choose: 'Elegir archivo',
  reading: 'Leyendo…',
  notBoard: 'Eso no es una exportación de un tablero de Trello.',
  tooBig: 'Ese archivo supera los 200 MB.',
  tooMany: 'Ese tablero tiene más de 20 000 tarjetas.',
  board: (cards: number, comments: number) =>
    `${count(cards)} ${one(cards) ? 'tarjeta' : 'tarjetas'}, ${count(comments)} ${one(comments) ? 'comentario' : 'comentarios'}`,
  archived: 'Traer las tarjetas archivadas',
  archivedHint: (n: number) => `${count(n)} ${one(n) ? 'tarjeta archivada va' : 'tarjetas archivadas van'} a una lista llamada Archived.`,
  loses:
    'Los archivos subidos se nombran con un enlace a la tarjeta. Los comentarios anteriores a las últimas 1000 acciones de Trello se quedan en Trello.',
  hint: 'El tablero se convierte en un proyecto, con sus listas, sus tarjetas y sus números, etiquetas, fechas, checklists y comentarios.',
  sending: (n: number, of: number) => `Importando… ${count(n)} de ${count(of)}`,
  keepOpen: 'Mantén esta página abierta hasta que termine.',
}
