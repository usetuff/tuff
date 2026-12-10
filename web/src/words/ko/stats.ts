import type * as en from '../stats.js'
import type { Words } from '../../data/words.js'

export const STATS: Words<typeof en.STATS> = {
  stats: '통계',
  open: '진행 중',
  overdue: '기한 지남',
  finishedFourWeeks: '완료, 4주',
  nOpen: (n: number) => `${n}개 진행 중`,
  nOverdue: (n: number) => `${n}개 기한 지남`,
  nFinishedFourWeeks: (n: number) => ` · 4주간 ${n}개 완료`,
  finishedByWeek: '주별 완료',
  inTwelveWeeks: (n: number) => `12주간 ${n}개`,
  thisWeek: '이번 주',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: '시간, 30일',
  aTask: '작업',
  notOnATask: '작업 외',
  activity: '활동',
  activeDays: (n: number) => `활동한 날 ${n}일`,
  actions: (n: number) => `작업 ${n}회`,
  activityOver: (weeks: number, days: string, actions: string) => `${weeks}주간 활동: ${days}, ${actions}`,
  less: '적음',
  more: '많음',
}
