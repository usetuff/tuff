import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: '检查你的工作区',
  body: '你的账号在你确认邮箱之前加入了这些工作区。如果那不是你，说明有人用你的账号加入了这些工作区，他们发布的内容会显示你的名字。',
  hint: '加入你认识的工作区，退出其他的。',
  join: '加入',
  leave: '退出',
  owner: '你是此工作区的所有者。',
  couldntSave: '无法保存，请重试。',
}
