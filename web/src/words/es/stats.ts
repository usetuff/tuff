import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const STATS: Words<typeof en.STATS> = {
  stats: 'Estadísticas',
  open: 'Abiertas',
  overdue: 'Vencidas',
  finishedFourWeeks: 'Completadas, 4 semanas',
  nOpen: (n: number) => `${n} ${one(n) ? 'abierta' : 'abiertas'}`,
  nOverdue: (n: number) => `${n} ${one(n) ? 'vencida' : 'vencidas'}`,
  nFinishedFourWeeks: (n: number) => ` · ${n} ${one(n) ? 'completada' : 'completadas'}, 4 sem.`,
  finishedByWeek: 'Completadas, por semana',
  inTwelveWeeks: (n: number) => `${n} en 12 semanas`,
  thisWeek: 'esta semana',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: 'Horas, 30 días',
  aTask: 'Una tarea',
  notOnATask: 'Fuera de una tarea',
  activity: 'Actividad',
  activeDays: (n: number) => `${n} ${one(n) ? 'día activo' : 'días activos'}`,
  actions: (n: number) => `${n} ${one(n) ? 'acción' : 'acciones'}`,
  activityOver: (weeks: number, days: string, actions: string) => `Actividad en ${weeks} semanas: ${days}, ${actions}`,
  less: 'Menos',
  more: 'Más',
}
