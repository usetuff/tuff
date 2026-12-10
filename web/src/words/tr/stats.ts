import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const STATS: Words<typeof en.STATS> = {
  stats: 'İstatistikler',
  open: 'Açık',
  overdue: 'Gecikmiş',
  finishedFourWeeks: 'Tamamlanan, 4 hafta',
  nOpen: (n: number) => `${count(n)} açık`,
  nOverdue: (n: number) => `${count(n)} gecikmiş`,
  nFinishedFourWeeks: (n: number) => ` · ${count(n)} tamamlandı, 4 hafta`,
  finishedByWeek: 'Tamamlanan, haftalık',
  inTwelveWeeks: (n: number) => `12 haftada ${count(n)}`,
  thisWeek: 'bu hafta',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: 'Saat, 30 gün',
  aTask: 'Bir görev',
  notOnATask: 'Görev dışında',
  activity: 'Aktivite',
  activeDays: (n: number) => `${count(n)} aktif gün`,
  actions: (n: number) => `${count(n)} işlem`,
  activityOver: (weeks: number, days: string, actions: string) => `Son ${weeks} haftadaki aktivite: ${days}, ${actions}`,
  less: 'Az',
  more: 'Çok',
}
