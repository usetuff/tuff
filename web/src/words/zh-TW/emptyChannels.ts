import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: '空頻道',
  nobody: '這個頻道沒有任何人',
  open: '開放給專案',
  remove: '刪除',
  reveals: (project: string) => `${project} 的所有人都會看到這個頻道的訊息和檔案。`,
  cancel: '取消',
  failed: '無法變更頻道，請再試一次。',
}
