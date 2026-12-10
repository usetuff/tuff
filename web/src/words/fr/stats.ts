import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const STATS: Words<typeof en.STATS> = {
  stats: 'Statistiques',
  open: 'Ouvertes',
  overdue: 'En retard',
  finishedFourWeeks: 'Terminées, 4 semaines',
  nOpen: (n: number) => `${n} ${one(n) ? 'ouverte' : 'ouvertes'}`,
  nOverdue: (n: number) => `${n} en retard`,
  nFinishedFourWeeks: (n: number) => ` · ${n} ${one(n) ? 'terminée' : 'terminées'}, 4 sem.`,
  finishedByWeek: 'Terminées, par semaine',
  inTwelveWeeks: (n: number) => `${n} en 12 semaines`,
  thisWeek: 'cette semaine',
  chart: (title: string, said: string) => `${title} : ${said}`,
  hoursThirtyDays: 'Heures, 30 jours',
  aTask: 'Une tâche',
  notOnATask: 'Hors tâche',
  activity: 'Activité',
  activeDays: (n: number) => `${n} ${one(n) ? 'jour actif' : 'jours actifs'}`,
  actions: (n: number) => `${n} ${one(n) ? 'action' : 'actions'}`,
  activityOver: (weeks: number, days: string, actions: string) => `Activité sur ${weeks} semaines : ${days}, ${actions}`,
  less: 'Moins',
  more: 'Plus',
}
