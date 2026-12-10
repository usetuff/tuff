import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: '這個任務已刪除，或你沒有存取權限。',
  age: (n: number) => `${n} 天`,
  created: (date: string) => `建立於 ${date}`,
  updated: (date: string) => `更新於 ${date}`,
}
