import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'Esta semana',
  thisMonth: 'Este mes',
  week: 'Semana',
  month: 'Mes',
  took: 'Asignadas',
  finished: 'Completadas',
  open: 'Abiertas',
  questions: 'Preguntas',
  nAnswered: (n: number) => `${n} ${one(n) ? 'respondida' : 'respondidas'}`,
  tokens: 'Tokens',
  noPrice: 'Sin precio',
  latest: 'Lo último',
  nothingThisWeek: 'Nada esta semana.',
  nothingThisMonth: 'Nada este mes.',
  noTasks: 'No hay tareas.',
  showMore: 'Mostrar más',
  nQuestions: (n: number) => `${n} ${one(n) ? 'pregunta' : 'preguntas'}`,
  tile: (label: string, n: string) => `${label}: ${n}`,
}
