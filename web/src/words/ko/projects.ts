import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: '아직 프로젝트가 없어요.',
  whatAProjectIs: '프로젝트에는 작업, 채팅, 문서, 공지가 한곳에 모여 있어요.',
  archive: '보관',
  more: '더 보기',
  moveToBin: '휴지통으로 이동',
  unarchive: '보관 취소',
  restore: '복원',
  deletePermanently: '영구 삭제',
  pressAgain: '한 번 더 누르세요',
  archivedOn: (day: string) => `${day} 보관됨`,
  deletedOn: (day: string, left: string) => `${day} 삭제됨 · ${left}`,
  lessThanADay: '하루 미만 남음',
  daysLeft: (n: number) => `${n}일 남음`,
}
