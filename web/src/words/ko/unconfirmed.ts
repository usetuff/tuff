import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: '워크스페이스를 확인하세요',
  body: '이메일을 확인하기 전에 내 계정이 이 워크스페이스들에 참여했어요. 내가 한 일이 아니라면 다른 사람이 그곳에서 내 계정을 사용한 것이고, 그 사람이 올린 내용에 내 이름이 표시돼요.',
  hint: '아는 워크스페이스에는 참여하고, 나머지에서는 나가세요.',
  join: '참여',
  leave: '나가기',
  owner: '내가 소유한 워크스페이스예요.',
  couldntSave: '저장하지 못했어요. 다시 시도해 주세요.',
}
