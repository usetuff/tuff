import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: '목록마다 프로젝트가 되고, 작업, 상태, 태그, 하위 작업, 체크리스트, 댓글을 함께 가져와요.',
  key: 'ClickUp API 토큰',
  where: 'ClickUp → Settings → Apps → API Token에서 만드세요. 이번 가져오기에만 쓰이고 끝나면 삭제돼요.',
  token: 'API 토큰',
  findLists: '목록 찾기',
  next: '다음',
  chooseAll: (name: string) => `${name}의 모든 목록 선택`,
  tooMany: '목록은 최대 50개까지 선택할 수 있어요.',
  pace: 'ClickUp의 하위 요금제에서는 시간당 약 2,000개의 작업을 가져올 수 있어요.',
}
