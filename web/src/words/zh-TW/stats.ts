import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'

export const STATS: Words<typeof en.STATS> = {
  stats: '統計',
  open: '進行中',
  overdue: '已逾期',
  finishedFourWeeks: '已完成（4 週）',
  nOpen: (n: number) => `${n} 個進行中`,
  nOverdue: (n: number) => `${n} 個已逾期`,
  nFinishedFourWeeks: (n: number) => ` · 4 週內完成 ${n} 個`,
  finishedByWeek: '每週完成數',
  inTwelveWeeks: (n: number) => `12 週內 ${n} 個`,
  thisWeek: '本週',
  chart: (title: string, said: string) => `${title}：${said}`,
  hoursThirtyDays: '工時（30 天）',
  aTask: '任務',
  notOnATask: '不屬於任務',
  activity: '動態',
  activeDays: (n: number) => `${n} 個活躍日`,
  actions: (n: number) => `${n} 次操作`,
  activityOver: (weeks: number, days: string, actions: string) => `${weeks} 週內的動態：${days}，${actions}`,
  less: '少',
  more: '多',
}
