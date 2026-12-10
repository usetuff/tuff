import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: '삭제되었거나 접근 권한이 없는 작업이에요.',
  age: (n: number) => `${n}일`,
  created: (date: string) => `${date}에 만듦`,
  updated: (date: string) => `${date}에 업데이트됨`,
}
