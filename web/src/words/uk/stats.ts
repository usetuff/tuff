import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

/* Counted tasks (завдання) are neuter. */
export const STATS: Words<typeof en.STATS> = {
  stats: 'Статистика',
  open: 'Відкриті',
  overdue: 'Прострочені',
  finishedFourWeeks: 'Виконано за 4 тижні',
  nOpen: (n: number) => `${count(n)} ${plural(n, { one: 'відкрите', few: 'відкриті', many: 'відкритих', other: 'відкритого' })}`,
  nOverdue: (n: number) =>
    `${count(n)} ${plural(n, { one: 'прострочене', few: 'прострочені', many: 'прострочених', other: 'простроченого' })}`,
  nFinishedFourWeeks: (n: number) => ` · виконано за 4 тижні: ${count(n)}`,
  finishedByWeek: 'Виконано, по тижнях',
  inTwelveWeeks: (n: number) => `${count(n)} за 12 тижнів`,
  thisWeek: 'цього тижня',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: 'Години за 30 днів',
  aTask: 'Завдання',
  notOnATask: 'Поза завданнями',
  activity: 'Активність',
  activeDays: (n: number) =>
    `${count(n)} ${plural(n, { one: 'активний день', few: 'активні дні', many: 'активних днів', other: 'активного дня' })}`,
  actions: (n: number) => `${count(n)} ${plural(n, { one: 'дія', few: 'дії', many: 'дій', other: 'дії' })}`,
  activityOver: (weeks: number, days: string, actions: string) =>
    `Активність за ${count(weeks)} ${plural(weeks, { one: 'тиждень', few: 'тижні', many: 'тижнів', other: 'тижня' })}: ${days}, ${actions}`,
  less: 'Менше',
  more: 'Більше',
}
