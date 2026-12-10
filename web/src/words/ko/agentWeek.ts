import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: '이번 주',
  thisMonth: '이번 달',
  week: '주',
  month: '월',
  took: '맡은 작업',
  finished: '완료',
  open: '진행 중',
  questions: '질문',
  nAnswered: (n: number) => `${n}개 답변됨`,
  tokens: '토큰',
  noPrice: '가격 없음',
  latest: '최근',
  nothingThisWeek: '이번 주에는 없어요.',
  nothingThisMonth: '이번 달에는 없어요.',
  noTasks: '작업이 없어요.',
  showMore: '더 보기',
  nQuestions: (n: number) => `질문 ${n}개`,
  tile: (label: string, n: string) => `${label}: ${n}`,
}
