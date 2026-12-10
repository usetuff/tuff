import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: '定时发送消息',
  later: '定时发送',
  tomorrowAt: (time: string) => `明天 ${time}`,
  mondayAt: (time: string) => `周一 ${time}`,
  custom: '自定义时间',
  set: '定时',
  heading: '定时消息',
  sends: (when: string) => `发送时间：${when}`,
  sendNow: '立即发送',
  edit: '编辑',
  reschedule: '更改时间',
  remove: '删除',
  seeAll: (n: number) => `查看全部 ${n} 条`,
  notSent: '未发送',
  roomLost: '你无法在该聊天中发送消息。',
  threadLost: '它所回复的消息已被删除。',
  failed: '无法发送。',
  goneRoom: '你已不在其中的聊天',
  inThread: '话题中的回复',
  past: '这个时间已经过了。',
  couldNot: '无法定时发送消息，请重试。',
  couldNotSend: '无法发送消息，请重试。',
}
