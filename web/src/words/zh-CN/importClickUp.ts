import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: '每个列表都会成为一个项目，连同它的任务、状态、标签、子任务、检查清单和评论。',
  key: 'ClickUp API 令牌',
  where: '在 ClickUp → Settings → Apps → API Token 中创建。它只用于这次导入，导入完成后即删除。',
  token: 'API 令牌',
  findLists: '查找列表',
  next: '下一步',
  chooseAll: (name: string) => `选择 ${name} 中的所有列表`,
  tooMany: '最多选择 50 个列表。',
  pace: 'ClickUp 的较低套餐每小时约可导入 2000 个任务。',
}
