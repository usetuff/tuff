import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'

export const STATS: Words<typeof en.STATS> = {
  stats: 'Վիճակագրություն',
  open: 'Բաց',
  overdue: 'Ժամկետանց',
  finishedFourWeeks: 'Կատարված, 4 շաբաթ',
  nOpen: (n: number) => `${n} բաց`,
  nOverdue: (n: number) => `${n} ժամկետանց`,
  nFinishedFourWeeks: (n: number) => ` · ${n} կատարված, 4 շաբ.`,
  finishedByWeek: 'Կատարված՝ ըստ շաբաթների',
  inTwelveWeeks: (n: number) => `12 շաբաթում՝ ${n}`,
  thisWeek: 'այս շաբաթ',
  chart: (title: string, said: string) => `${title}՝ ${said}`,
  hoursThirtyDays: 'Ժամեր, 30 օր',
  aTask: 'Առաջադրանք',
  notOnATask: 'Առաջադրանքից դուրս',
  activity: 'Ակտիվություն',
  activeDays: (n: number) => `${n} ակտիվ օր`,
  actions: (n: number) => `${n} գործողություն`,
  activityOver: (weeks: number, days: string, actions: string) => `Ակտիվությունը ${weeks} շաբաթում՝ ${days}, ${actions}`,
  less: 'Պակաս',
  more: 'Ավելի',
}
