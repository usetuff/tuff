import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `关于 ${name}`,
  openTheirPage: '在“成员与智能体”中打开其主页',
  couldNotLoad: '无法加载此资料。',
  removed: '已不在此工作区',
  removedSays: '其消息和任务保持原样。此人无法再登录此工作区。',
  localTime: (clock: string) => `当地时间 ${clock}`,
  message: '发消息',
  projectsYouShare: '共同的项目',
  nOpen: (n: number) => `${n} 个进行中`,
  nOverdue: (n: number) => `${n} 个已逾期`,
  nDone: (n: number) => `30 天内完成 ${n} 个`,
  assignedTo: (self: boolean, name: string, n: number) => `${self ? '分配给你' : `分配给 ${name}`} · ${n} 个进行中`,
}
