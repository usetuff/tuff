import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Ouvrir le journal de temps',
  back: 'Paramètres',
  title: 'Journal de temps',
  when: 'Dates',
  thisWeek: 'Cette semaine',
  lastWeek: 'La semaine dernière',
  thisMonth: 'Ce mois-ci',
  lastMonth: 'Le mois dernier',
  custom: 'Personnalisé',
  from: 'Du',
  to: 'Au',
  total: 'Total',
  people: 'Personnes',
  everyone: 'Tout le monde',
  noTask: 'Aucune tâche',
  deletedTask: 'Tâche supprimée',
  someone: 'Quelqu’un',
  nothing: 'Aucun temps saisi sur ces dates.',
  nothingTheirs: (name: string) => `${name} n’a saisi aucun temps sur ces dates.`,
  more: 'Afficher plus',
  couldNotLoad: 'Impossible de charger le journal de temps. Réessayez.',
  onlyTheirs: (name: string) => `Afficher uniquement le temps de ${name}`,
}
