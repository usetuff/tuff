import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: '삭제되었거나 접근 권한이 없는 작업이에요.',
  age: (n: number) => `${n}일`,
  created: (date: string) => `${date}에 만듦`,
  updated: (date: string) => `${date}에 업데이트됨`,
  completed: (title: string) => `${title} 완료됨`,
  completeAsk: (title: string) => `‘${title}’ 작업을 완료할까요?`,
  completeParts: (n: number) => `아직 열려 있는 하위 작업 ${n}개도 함께 완료돼요.`,
  complete: '완료하기',
}
