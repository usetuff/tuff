import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: '这看起来像一个密钥。智能体和项目中的所有人都会看到它。',
  inRoom: '这看起来像一个密钥。智能体和此聊天中的所有人都会看到它。',
  removeIt: '移除',
  sendAnyway: '仍然发送',
  keepIt: '保留',
}
