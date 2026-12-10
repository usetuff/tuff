import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: '加入目前的工作',
  nowHint: (name: string) => `${name} 會在步驟之間讀取`,
  next: '下次執行',
  nextHint: (name: string) => `${name} 會在這次執行結束後讀取`,
  restart: '重新開始',
  restartHint: '停止這次執行，並帶著你的訊息重新開始',
  notSent: (name: string) => `未傳送給 ${name}`,
  notSentHint: '只是一則留言。除非你提及代理程式，否則它不會收到。',
  how: (name: string) => `${name} 如何接收`,
  waitingFor: (name: string) => `等待 ${name} 的下次執行`,
  sentWhenContinues: '繼續時傳送',
  edit: '編輯',
  remove: '移除',
  couldntRemove: '無法移除，請再試一次。',
  sent: (name: string) => `已傳送給 ${name}`,
  waits: (name: string) => `等待 ${name} 的下次執行`,
  restarting: (name: string) => `${name} 將帶著它重新開始`,
  got: (name: string) => `${name} 已收到`,
  removed: (name: string) => `已從 ${name} 的佇列中移除`,
}
