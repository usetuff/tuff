import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: '快速動作',
  on: (handle: string) => `快速動作 · ${handle}`,
  mine: '你的',
  projects: '專案的',
  none: '儲存你常送出的請求，例如「審查一下」或「寫測試」。',
  add: '新增快速動作',
  edit: (name: string) => `編輯${name}`,
  name: '名稱',
  text: '要請求什麼',
  agent: '代理程式',
  noAgent: '不指定代理程式',
  shared: '供專案所有人使用',
  send: '以留言送出',
  sent: '已送出',
  agentGone: '它的代理程式不在此專案中。',
  tooMany: '最多可儲存 20 個。請先刪除一個。',
  failed: '沒有成功。請再試一次。',
}
