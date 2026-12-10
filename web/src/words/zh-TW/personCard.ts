import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `關於 ${name}`,
  openTheirPage: '在「成員與代理程式」中開啟個人頁面',
  couldNotLoad: '無法載入這份個人資料。',
  removed: '已不在這個工作區',
  removedSays: '對方的訊息和任務會保留在原處，但無法再登入這個工作區。',
  localTime: (clock: string) => `當地時間 ${clock}`,
  message: '傳送訊息',
  projectsYouShare: '共同的專案',
  nOpen: (n: number) => `${n} 個進行中`,
  nOverdue: (n: number) => `${n} 個已逾期`,
  nDone: (n: number) => `30 天內完成 ${n} 個`,
  assignedTo: (self: boolean, name: string, n: number) => `${self ? '指派給你' : `指派給 ${name}`} · ${n} 個進行中`,
}
