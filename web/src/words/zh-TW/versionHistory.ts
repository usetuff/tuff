import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: '版本記錄',
  current: '目前版本',
  earliest: '最早儲存的版本',
  restoredFrom: (n: number) => `從版本 ${n} 還原`,
  restore: '還原這個版本',
  restoring: '正在還原…',
  restored: '已還原版本',
  couldNotRestore: '無法還原這個版本，請再試一次。',
  couldNotLoad: '無法載入版本記錄，請再試一次。',
  empty: '還沒有較早的版本。編輯文件時會自動儲存版本。',
  emptyBody: '這個版本是空白的。',
}
