import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

/* Tasks (attività) are feminine. */
export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'Questa settimana',
  thisMonth: 'Questo mese',
  week: 'Settimana',
  month: 'Mese',
  took: 'Prese in carico',
  finished: 'Completate',
  open: 'Aperte ora',
  questions: 'Domande',
  nAnswered: (n: number) => `${n} con risposta`,
  tokens: 'Token',
  noPrice: 'Nessun prezzo',
  latest: 'Più recenti',
  nothingThisWeek: 'Niente questa settimana.',
  nothingThisMonth: 'Niente questo mese.',
  noTasks: 'Nessuna attività.',
  showMore: 'Mostra altro',
  nQuestions: (n: number) => (one(n) ? `${n} domanda` : `${n} domande`),
  tile: (label: string, n: string) => `${label}: ${n}`,
}
