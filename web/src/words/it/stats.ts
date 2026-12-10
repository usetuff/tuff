import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

/* Tasks (attività) are feminine. */
export const STATS: Words<typeof en.STATS> = {
  stats: 'Statistiche',
  open: 'Aperte',
  overdue: 'In ritardo',
  finishedFourWeeks: 'Completate, 4 settimane',
  nOpen: (n: number) => `${n} ${one(n) ? 'aperta' : 'aperte'}`,
  nOverdue: (n: number) => `${n} in ritardo`,
  nFinishedFourWeeks: (n: number) => ` · ${n} ${one(n) ? 'completata' : 'completate'}, 4 sett.`,
  finishedByWeek: 'Completate, per settimana',
  inTwelveWeeks: (n: number) => `${n} in 12 settimane`,
  thisWeek: 'questa settimana',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: 'Ore, 30 giorni',
  aTask: 'Un’attività',
  notOnATask: 'Non su un’attività',
  activity: 'Cronologia',
  activeDays: (n: number) => `${n} ${one(n) ? 'giorno attivo' : 'giorni attivi'}`,
  actions: (n: number) => `${n} ${one(n) ? 'azione' : 'azioni'}`,
  activityOver: (weeks: number, days: string, actions: string) => `Cronologia delle ultime ${weeks} settimane: ${days}, ${actions}`,
  less: 'Meno',
  more: 'Più',
}
