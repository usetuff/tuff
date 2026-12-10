import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: '워크스페이스 없음',
  body: '아직 참여한 워크스페이스가 없어요.',
  create: '워크스페이스 만들기',
  cantCreate: '다른 사람에게 워크스페이스에 초대해 달라고 요청하세요.',
  invited: '초대',
  join: '참여',
  fromEmail: (host: string) => `이메일의 링크 사용 · ${host}`,
  joining: '참여하는 중…',
  couldntJoin: '참여하지 못했어요. 다시 시도해 주세요.',
  signedInAs: (email: string) => `${email}(으)로 로그인됨`,
  signOut: '로그아웃',
  deleteAccount: '계정 삭제',
}
