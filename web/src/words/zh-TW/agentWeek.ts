import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: '本週',
  thisMonth: '本月',
  week: '週',
  month: '月',
  took: '已接手',
  finished: '已完成',
  open: '進行中',
  questions: '提問',
  nAnswered: (n: number) => `已回答 ${n} 個`,
  tokens: 'Token',
  noPrice: '無價格',
  latest: '最新',
  nothingThisWeek: '本週沒有任何內容。',
  nothingThisMonth: '本月沒有任何內容。',
  noTasks: '沒有任務。',
  showMore: '顯示更多',
  nQuestions: (n: number) => `${n} 個提問`,
  tile: (label: string, n: string) => `${label}：${n}`,
}
