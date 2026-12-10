import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `${name} 님 정보`,
  openTheirPage: '사람 및 에이전트에서 페이지 열기',
  couldNotLoad: '이 프로필을 불러오지 못했어요.',
  removed: '더 이상 이 워크스페이스에 없음',
  removedSays: '메시지와 작업은 그대로 남아 있어요. 이 워크스페이스에 로그인할 수 없어요.',
  localTime: (clock: string) => `현지 시간 ${clock}`,
  message: '메시지',
  projectsYouShare: '함께 있는 프로젝트',
  nOpen: (n: number) => `${n}개 진행 중`,
  nOverdue: (n: number) => `${n}개 기한 지남`,
  nDone: (n: number) => `30일 동안 ${n}개 완료`,
  assignedTo: (self: boolean, name: string, n: number) => `담당: ${self ? '나' : name} · ${n}개 진행 중`,
}
