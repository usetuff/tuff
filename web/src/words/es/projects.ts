import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Aún no hay proyectos.',
  whatAProjectIs: 'Un proyecto reúne sus tareas, su chat, sus documentos y sus anuncios en un solo lugar.',
  archive: 'Archivar',
  more: 'Más',
  moveToBin: 'Mover a la papelera',
  unarchive: 'Desarchivar',
  restore: 'Restaurar',
  deletePermanently: 'Eliminar definitivamente',
  pressAgain: 'Pulsa otra vez',
  archivedOn: (day: string) => `archivado el ${day}`,
  deletedOn: (day: string, left: string) => `eliminado el ${day} · ${left}`,
  lessThanADay: 'queda menos de un día',
  daysLeft: (n: number) => (one(n) ? `queda ${n} día` : `quedan ${n} días`),
}
