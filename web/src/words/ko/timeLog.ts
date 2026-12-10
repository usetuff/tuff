import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: '시간 기록 열기',
  back: '설정',
  title: '시간 기록',
  when: '기간',
  thisWeek: '이번 주',
  lastWeek: '지난주',
  thisMonth: '이번 달',
  lastMonth: '지난달',
  custom: '사용자 지정',
  from: '시작',
  to: '종료',
  total: '합계',
  people: '사람',
  everyone: '모두',
  noTask: '작업 없음',
  deletedTask: '삭제된 작업',
  someone: '알 수 없는 사용자',
  nothing: '이 기간에 기록된 시간이 없어요.',
  nothingTheirs: (name: string) => `${name} 님이 이 기간에 기록한 시간이 없어요.`,
  more: '더 보기',
  couldNotLoad: '시간 기록을 불러오지 못했어요. 다시 시도해 주세요.',
  onlyTheirs: (name: string) => `${name} 님의 시간만 보기`,
}
