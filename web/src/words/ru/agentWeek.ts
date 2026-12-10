import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'На этой неделе',
  thisMonth: 'В этом месяце',
  week: 'Неделя',
  month: 'Месяц',
  took: 'Взято',
  finished: 'Выполнено',
  open: 'Открыто сейчас',
  questions: 'Вопросы',
  nAnswered: (n: number) => `С ответом: ${count(n)}`,
  tokens: 'Токены',
  noPrice: 'Без цены',
  latest: 'Последние',
  nothingThisWeek: 'На этой неделе ничего.',
  nothingThisMonth: 'В этом месяце ничего.',
  noTasks: 'Задач нет.',
  showMore: 'Показать ещё',
  nQuestions: (n: number) => `${count(n)} ${plural(n, { one: 'вопрос', few: 'вопроса', many: 'вопросов', other: 'вопроса' })}`,
  tile: (label: string, n: string) => `${label}: ${n}`,
}
