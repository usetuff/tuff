import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

/* A count stands after a colon wherever the word before it would have to
   agree with it: «Открыто: 3». */
export const STATS: Words<typeof en.STATS> = {
  stats: 'Статистика',
  open: 'Открыто',
  overdue: 'Просрочено',
  finishedFourWeeks: 'Выполнено за 4 недели',
  nOpen: (n: number) => `Открыто: ${count(n)}`,
  nOverdue: (n: number) => `Просрочено: ${count(n)}`,
  nFinishedFourWeeks: (n: number) => ` · выполнено за 4 недели: ${count(n)}`,
  finishedByWeek: 'Выполнено по неделям',
  inTwelveWeeks: (n: number) => `${count(n)} за 12 недель`,
  thisWeek: 'эта неделя',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: 'Часы за 30 дней',
  aTask: 'Задача',
  notOnATask: 'Без задачи',
  activity: 'Активность',
  activeDays: (n: number) =>
    `${count(n)} ${plural(n, { one: 'активный день', few: 'активных дня', many: 'активных дней', other: 'активного дня' })}`,
  actions: (n: number) => `${count(n)} ${plural(n, { one: 'действие', few: 'действия', many: 'действий', other: 'действия' })}`,
  activityOver: (weeks: number, days: string, actions: string) =>
    `Активность за ${count(weeks)} ${plural(weeks, { one: 'неделю', few: 'недели', many: 'недель', other: 'недели' })}: ${days}, ${actions}`,
  less: 'Меньше',
  more: 'Больше',
}
