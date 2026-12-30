import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: '转发',
  head: '转发消息',
  find: '频道或成员',
  channels: '频道',
  people: '成员',
  nothing: '没有找到该名称的内容。',
  note: '添加备注',
  closed: '这条消息来自私密对话。',
  oneWillRead: (who: string) => `${who} 将能阅读这条消息并打开其中的文件。`,
  oneWillReadOnly: (who: string) => `${who} 将能阅读这条消息。`,
  everyoneWillRead: (where: string) => `${where} 中的所有人都将能阅读这条消息并打开其中的文件。`,
  everyoneWillReadOnly: (where: string) => `${where} 中的所有人都将能阅读这条消息。`,
  sent: (where: string) => `已转发给 ${where}`,
  forwarded: '已转发',
  from: (where: string) => `来自 ${where}`,
  fromDirect: '来自私信',
  full: '此工作区存储空间已满，无法发送文件。',
  failed: '无法转发这条消息。请重试。',
}
