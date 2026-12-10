import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'

/* A role by the name a person reads. */
const ROLES: Record<string, string> = {
  owner: '소유자',
  admin: '관리자',
  member: '멤버',
  guest: '게스트',
  client: '클라이언트',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: '테마: 시스템 설정',
  themeLight: '테마: 라이트',
  themeDark: '테마: 다크',
  back: '뒤로',
  notifications: '알림',
  unread: (n: number) => `알림, 읽지 않음 ${n}개`,
  newElsewhere: '다른 워크스페이스에 새 알림',
  newThere: '새 알림',
  domainStopped: '도메인이 작동을 멈췄어요',
  yourAccount: '내 계정',
  active: '활동 중',
  away: '자리 비움',
  busy: '방해 금지',
  accountSettings: '계정 설정',
  help: '도움말',
  workspaceSettings: '워크스페이스 설정',
  opensAt: (where: string) => `새 탭에서 ${where} 열기`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
