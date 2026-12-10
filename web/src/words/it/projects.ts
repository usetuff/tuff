import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Ancora nessun progetto.',
  whatAProjectIs: 'Un progetto riunisce attività, chat, documenti e annunci in un unico posto.',
  archive: 'Archivia',
  more: 'Altro',
  moveToBin: 'Sposta nel cestino',
  unarchive: 'Annulla archiviazione',
  restore: 'Ripristina',
  deletePermanently: 'Elimina definitivamente',
  pressAgain: 'Premi di nuovo',
  archivedOn: (day: string) => `archiviato ${day}`,
  deletedOn: (day: string, left: string) => `eliminato ${day} · ${left}`,
  lessThanADay: 'manca meno di un giorno',
  daysLeft: (n: number) => (one(n) ? `manca ${n} giorno` : `mancano ${n} giorni`),
}
