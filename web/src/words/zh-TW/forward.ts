import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: '轉寄',
  head: '轉寄訊息',
  find: '頻道或成員',
  channels: '頻道',
  people: '成員',
  nothing: '找不到這個名稱。',
  note: '新增備註',
  closed: '這則訊息來自私人對話。',
  oneWillRead: (who: string) => `${who} 將能閱讀這則訊息並開啟其中的檔案。`,
  oneWillReadOnly: (who: string) => `${who} 將能閱讀這則訊息。`,
  everyoneWillRead: (where: string) => `${where} 中的所有人都將能閱讀這則訊息並開啟其中的檔案。`,
  everyoneWillReadOnly: (where: string) => `${where} 中的所有人都將能閱讀這則訊息。`,
  sent: (where: string) => `已轉寄給 ${where}`,
  forwarded: '已轉寄',
  from: (where: string) => `來自 ${where}`,
  fromDirect: '來自私人訊息',
  full: '此工作區的儲存空間已滿，無法傳送檔案。',
  failed: '無法轉寄這則訊息。請再試一次。',
}
