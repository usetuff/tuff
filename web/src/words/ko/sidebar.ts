import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'
import { josa } from './grammar.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: '다이렉트',
  chat: '채팅',
  moreProjects: (n: number) => `프로젝트 ${n}개 더 보기`,
  moreChats: (n: number) => `채팅 ${n}개 더 보기`,
  showInList: '목록에 표시',
  hide: '숨기기',
  hidden: '숨김',
  leaveChannel: '채널 나가기',
  leaveName: (room: string) => `#${room}에서 나갈까요?`,
  leaveChosen: (room: string) => `더 이상 ${josa(`#${room}`, '이')} 보이지 않아요. 채널에 있는 사람이 다시 추가할 수 있어요.`,
  leaveOpen: (room: string) =>
    `${josa(`#${room}`, '은')} 프로젝트의 모든 사람에게 계속 열려 있어요. 채팅 더 보기로 옮겨지고, 누군가 나를 멘션할 때만 알림을 받아요.`,
  leave: '나가기',
  leaving: '나가는 중…',
  cancel: '취소',
  couldntLeave: '나가지 못했어요. 다시 시도해 주세요.',
  showLess: '간단히 보기',
}
