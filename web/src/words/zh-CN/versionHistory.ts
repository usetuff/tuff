import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: '版本历史',
  current: '当前版本',
  earliest: '最早保存的版本',
  restoredFrom: (n: number) => `从版本 ${n} 恢复`,
  restore: '恢复此版本',
  restoring: '正在恢复…',
  restored: '版本已恢复',
  couldNotRestore: '无法恢复此版本，请重试。',
  couldNotLoad: '无法加载版本历史，请重试。',
  empty: '暂无早期版本。编辑文档时会自动保存版本。',
  emptyBody: '此版本为空。',
}
