import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'

export const STATS: Words<typeof en.STATS> = {
  stats: '统计',
  open: '进行中',
  overdue: '已逾期',
  finishedFourWeeks: '已完成（4 周）',
  nOpen: (n: number) => `${n} 个进行中`,
  nOverdue: (n: number) => `${n} 个已逾期`,
  nFinishedFourWeeks: (n: number) => ` · 4 周内完成 ${n} 个`,
  finishedByWeek: '每周完成数',
  inTwelveWeeks: (n: number) => `12 周内 ${n} 个`,
  thisWeek: '本周',
  chart: (title: string, said: string) => `${title}：${said}`,
  hoursThirtyDays: '工时（30 天）',
  aTask: '任务',
  notOnATask: '不属于任务',
  activity: '动态',
  activeDays: (n: number) => `${n} 个活跃日`,
  actions: (n: number) => `${n} 次操作`,
  activityOver: (weeks: number, days: string, actions: string) => `${weeks} 周内的动态：${days}，${actions}`,
  less: '少',
  more: '多',
}
