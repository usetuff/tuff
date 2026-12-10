import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Buscar en la actividad',
  all: 'Todo',
  noneMatch: (words: string) => `Ninguna actividad coincide con “${words}”.`,
  noneIn: (tab: string) => `Aún no hay actividad en ${tab}.`,
  emptyBody: 'Todo lo que pasa en este proyecto aparece aquí, con quién lo hizo y cuándo.',
  showMore: 'Mostrar más',
}
