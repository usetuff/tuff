import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: '此任务已被删除，或你没有访问权限。',
  age: (n: number) => `${n} 天`,
  created: (date: string) => `创建于 ${date}`,
  updated: (date: string) => `更新于 ${date}`,
  completed: (title: string) => `已完成任务：${title}`,
  completeAsk: (title: string) => `完成“${title}”？`,
  completeParts: (n: number) => `${n} 个未完成的子任务也会一并完成。`,
  complete: '完成',
}
