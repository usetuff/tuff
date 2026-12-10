import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: '本周',
  thisMonth: '本月',
  week: '周',
  month: '月',
  took: '已接手',
  finished: '已完成',
  open: '进行中',
  questions: '提问',
  nAnswered: (n: number) => `已回答 ${n} 个`,
  tokens: 'Token',
  noPrice: '无价格',
  latest: '最新',
  nothingThisWeek: '本周没有内容。',
  nothingThisMonth: '本月没有内容。',
  noTasks: '没有任务。',
  showMore: '显示更多',
  nQuestions: (n: number) => `${n} 个提问`,
  tile: (label: string, n: string) => `${label}：${n}`,
}
