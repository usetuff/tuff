import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: '排定傳送訊息',
  later: '排定稍後傳送',
  tomorrowAt: (time: string) => `明天 ${time}`,
  mondayAt: (time: string) => `週一 ${time}`,
  custom: '自訂時間',
  set: '排定',
  heading: '已排定',
  sends: (when: string) => `傳送時間：${when}`,
  sendNow: '立即傳送',
  edit: '編輯',
  reschedule: '變更時間',
  remove: '刪除',
  seeAll: (n: number) => `查看全部 ${n} 則`,
  notSent: '未傳送',
  roomLost: '你無法在這個聊天中傳送訊息。',
  threadLost: '它回覆的訊息已刪除。',
  failed: '無法傳送。',
  goneRoom: '你已不在其中的聊天',
  inThread: '討論串中的回覆',
  past: '這個時間已經過了。',
  couldNot: '無法排定訊息，請再試一次。',
  couldNotSend: '無法傳送訊息，請再試一次。',
}
