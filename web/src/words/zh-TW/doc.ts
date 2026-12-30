import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'

export const DOC: Words<typeof en.DOC> = {
  previous: '上一個',
  next: '下一個',
  markUp: '標註',
  arrow: '箭頭',
  box: '方框',
  pen: '畫筆',
  addToReply: '加到回覆',
  markFailed: '無法準備圖片，請再試一次。',
  gone: (name: string) => `${name} — 已無法使用`,
  privatePicture: '無法顯示圖片',
  offline: (name: string) => `${name} — 離線時無法使用`,
  downloadName: (name: string) => `下載 ${name}`,
  download: '下載',
  file: '檔案',
  couldNotShow: '無法顯示。',
  attachments: (n: number) => `${n} 個附件`,
  downloadAll: '全部下載',
  open: '開啟',
}
