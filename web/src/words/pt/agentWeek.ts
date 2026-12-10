import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'Esta semana',
  thisMonth: 'Este mês',
  week: 'Semana',
  month: 'Mês',
  took: 'Assumidas',
  finished: 'Concluídas',
  open: 'Abertas agora',
  questions: 'Perguntas',
  nAnswered: (n: number) => `${n} ${one(n) ? 'respondida' : 'respondidas'}`,
  tokens: 'Tokens',
  noPrice: 'Sem preço',
  latest: 'Mais recentes',
  nothingThisWeek: 'Nada esta semana.',
  nothingThisMonth: 'Nada este mês.',
  noTasks: 'Nenhuma tarefa.',
  showMore: 'Mostrar mais',
  nQuestions: (n: number) => `${n} ${one(n) ? 'pergunta' : 'perguntas'}`,
  tile: (label: string, n: string) => `${label}: ${n}`,
}
