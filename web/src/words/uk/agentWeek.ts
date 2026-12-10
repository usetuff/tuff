import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'Цього тижня',
  thisMonth: 'Цього місяця',
  week: 'Тиждень',
  month: 'Місяць',
  took: 'Отримано',
  finished: 'Виконано',
  open: 'Відкрито зараз',
  questions: 'Запитання',
  nAnswered: (n: number) => `${count(n)} з відповіддю`,
  tokens: 'Токени',
  noPrice: 'Без ціни',
  latest: 'Останнє',
  nothingThisWeek: 'Цього тижня нічого.',
  nothingThisMonth: 'Цього місяця нічого.',
  noTasks: 'Завдань немає.',
  showMore: 'Показати більше',
  nQuestions: (n: number) => `${count(n)} ${plural(n, { one: 'запитання', few: 'запитання', many: 'запитань', other: 'запитання' })}`,
  tile: (label: string, n: string) => `${label}: ${n}`,
}
