import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: '메시지 예약',
  later: '나중에 보내도록 예약',
  tomorrowAt: (time: string) => `내일 ${time}`,
  mondayAt: (time: string) => `월요일 ${time}`,
  custom: '사용자 지정 시간',
  set: '예약',
  heading: '예약됨',
  sends: (when: string) => `${when}에 보냄`,
  sendNow: '지금 보내기',
  edit: '편집',
  reschedule: '시간 변경',
  remove: '삭제',
  seeAll: (n: number) => `${n}개 모두 보기`,
  notSent: '보내지 못함',
  roomLost: '그 대화방에는 메시지를 보낼 수 없어요.',
  threadLost: '답글을 단 메시지가 삭제되었어요.',
  failed: '보내지 못했어요.',
  goneRoom: '더 이상 참여하지 않는 채팅',
  inThread: '스레드의 답글',
  past: '이미 지난 시간이에요.',
  couldNot: '메시지를 예약하지 못했어요. 다시 시도해 주세요.',
  couldNotSend: '메시지를 보내지 못했어요. 다시 시도해 주세요.',
}
