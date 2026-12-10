import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: '빈 채널',
  nobody: '이 채널에 아무도 없어요',
  open: '프로젝트에 공개',
  remove: '삭제',
  reveals: (project: string) => `${project}의 모든 사람이 이 채널의 메시지와 파일을 보게 돼요.`,
  cancel: '취소',
  failed: '채널을 변경하지 못했어요. 다시 시도해 주세요.',
}
