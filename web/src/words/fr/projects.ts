import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Aucun projet pour l’instant.',
  whatAProjectIs: 'Un projet réunit ses tâches, sa discussion, ses documents et ses annonces au même endroit.',
  archive: 'Archiver',
  more: 'Plus',
  moveToBin: 'Mettre à la corbeille',
  unarchive: 'Désarchiver',
  restore: 'Restaurer',
  deletePermanently: 'Supprimer définitivement',
  pressAgain: 'Appuyez à nouveau',
  archivedOn: (day: string) => `archivé le ${day}`,
  deletedOn: (day: string, left: string) => `supprimé le ${day} · ${left}`,
  lessThanADay: 'moins d’un jour restant',
  daysLeft: (n: number) => (one(n) ? `${n} jour restant` : `${n} jours restants`),
}
