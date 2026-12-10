import type * as en from '../newWorkspace.js'
import type { Words } from '../../data/words.js'
import { josa } from './grammar.js'

export const NEW_WORKSPACE: Words<typeof en.NEW_WORKSPACE> = {
  addressTaken: '방금 다른 사람이 이 주소를 사용했어요.',
  couldntCreate: '워크스페이스를 만들지 못했어요. 다시 시도해 주세요.',
  onlyOwners: '이 서버의 소유자만 워크스페이스를 만들 수 있어요.',
  newWorkspace: '새 워크스페이스',
  creating: '만드는 중…',
  create: '워크스페이스 만들기',
  name: '이름',
  address: '주소',
  icon: '아이콘',
  removePicture: '사진 삭제',
  symbol: '기호',
  firstLetter: '첫 글자',
  colour: '색상',
  uploadPicture: '사진 업로드',
  available: '사용 가능',
  shape: '문자, 숫자, 하이픈으로 3~40자를 입력하세요.',
  taken: '이미 사용 중이에요.',
  isAvailable: (slug: string) => `${josa(slug, '은')} 사용할 수 있어요`,
  goToWorkspace: '워크스페이스로 이동',
  skip: '건너뛰기',
  sending: '보내는 중…',
  sendMany: (n: number) => `초대장 ${n}개 보내기`,
  sendOne: '초대장 보내기',
  isReady: (name: string) => `${josa(name, '이')} 준비되었어요. 누구를 초대할까요?`,
  peopleHint: '주소마다 7일 동안 유효한 이메일 초대장을 받아요.',
  notSentOne: '이 초대장은 보내지 못했어요.',
  notSentMany: (n: number) => `초대장 ${n}개를 보내지 못했어요.`,
}
