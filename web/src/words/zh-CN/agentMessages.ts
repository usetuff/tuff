import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: '加入当前工作',
  nowHint: (name: string) => `${name} 会在步骤之间读取`,
  next: '下次运行',
  nextHint: (name: string) => `${name} 会在本次运行结束后读取`,
  restart: '重新开始',
  restartHint: '停止本次运行，并带着你的消息重新开始',
  notSent: (name: string) => `未发送给 ${name}`,
  notSentHint: '只是一条评论。除非你提及智能体，否则它不会收到。',
  how: (name: string) => `${name} 如何接收`,
  waitingFor: (name: string) => `等待 ${name} 的下次运行`,
  sentWhenContinues: '继续时发送',
  edit: '编辑',
  remove: '移除',
  couldntRemove: '无法移除，请重试。',
  sent: (name: string) => `已发送给 ${name}`,
  waits: (name: string) => `等待 ${name} 的下次运行`,
  restarting: (name: string) => `${name} 将带着它重新开始`,
  got: (name: string) => `${name} 已收到`,
  removed: (name: string) => `已从 ${name} 的队列中移除`,
}
