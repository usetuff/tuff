import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: '활동에서 찾기',
  all: '전체',
  noneMatch: (words: string) => `“${words}”에 맞는 활동이 없어요.`,
  noneIn: (tab: string) => `${tab}에 아직 활동이 없어요.`,
  emptyBody: '이 프로젝트에서 일어나는 모든 일이 누가 언제 했는지와 함께 여기에 표시돼요.',
  showMore: '더 보기',
}
