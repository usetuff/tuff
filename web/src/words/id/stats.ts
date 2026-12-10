import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'

export const STATS: Words<typeof en.STATS> = {
  stats: 'Statistik',
  open: 'Terbuka',
  overdue: 'Terlambat',
  finishedFourWeeks: 'Selesai, 4 minggu',
  nOpen: (n: number) => `${n} terbuka`,
  nOverdue: (n: number) => `${n} terlambat`,
  nFinishedFourWeeks: (n: number) => ` · ${n} selesai, 4 minggu`,
  finishedByWeek: 'Selesai, per minggu',
  inTwelveWeeks: (n: number) => `${n} dalam 12 minggu`,
  thisWeek: 'minggu ini',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: 'Jam, 30 hari',
  aTask: 'Tugas',
  notOnATask: 'Bukan untuk tugas',
  activity: 'Aktivitas',
  activeDays: (n: number) => `${n} hari aktif`,
  actions: (n: number) => `${n} tindakan`,
  activityOver: (weeks: number, days: string, actions: string) => `Aktivitas selama ${weeks} minggu: ${days}, ${actions}`,
  less: 'Sedikit',
  more: 'Banyak',
}
