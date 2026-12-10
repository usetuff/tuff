import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: '建立任務',
  deleteTasks: '刪除任務',
  createChannels: '建立頻道',
  deleteChannels: '刪除頻道',
  editOthers: '編輯他人的任務',
  changeSettings: '變更設定',
  editOthersHint: '也包括他人的公告、文件和留言',
  deleteTasksHint: '也包括他人的文件、檔案和連結',
}
