import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'Cette semaine',
  thisMonth: 'Ce mois-ci',
  week: 'Semaine',
  month: 'Mois',
  took: 'Attribuées',
  finished: 'Terminées',
  open: 'Ouvertes',
  questions: 'Questions',
  nAnswered: (n: number) => `${n} avec réponse`,
  tokens: 'Jetons',
  noPrice: 'Sans prix',
  latest: 'Dernières actions',
  nothingThisWeek: 'Rien cette semaine.',
  nothingThisMonth: 'Rien ce mois-ci.',
  noTasks: 'Aucune tâche.',
  showMore: 'Afficher plus',
  nQuestions: (n: number) => `${n} ${one(n) ? 'question' : 'questions'}`,
  tile: (label: string, n: string) => `${label} : ${n}`,
}
