import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const STATS: Words<typeof en.STATS> = {
  stats: 'Estatísticas',
  open: 'Abertas',
  overdue: 'Atrasadas',
  finishedFourWeeks: 'Concluídas, 4 semanas',
  nOpen: (n: number) => `${n} ${one(n) ? 'aberta' : 'abertas'}`,
  nOverdue: (n: number) => `${n} ${one(n) ? 'atrasada' : 'atrasadas'}`,
  nFinishedFourWeeks: (n: number) => ` · ${n} ${one(n) ? 'concluída' : 'concluídas'}, 4 sem.`,
  finishedByWeek: 'Concluídas, por semana',
  inTwelveWeeks: (n: number) => `${n} em 12 semanas`,
  thisWeek: 'esta semana',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: 'Horas, 30 dias',
  aTask: 'Uma tarefa',
  notOnATask: 'Fora de tarefas',
  activity: 'Atividade',
  activeDays: (n: number) => `${n} ${one(n) ? 'dia ativo' : 'dias ativos'}`,
  actions: (n: number) => `${n} ${one(n) ? 'ação' : 'ações'}`,
  activityOver: (weeks: number, days: string, actions: string) => `Atividade em ${weeks} semanas: ${days}, ${actions}`,
  less: 'Menos',
  more: 'Mais',
}
