import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: '没有工作区',
  body: '你还没有加入任何工作区。',
  create: '创建工作区',
  cantCreate: '请让别人邀请你加入他们的工作区。',
  invited: '邀请',
  join: '加入',
  fromEmail: (host: string) => `使用邮件中的链接 · ${host}`,
  joining: '正在加入…',
  couldntJoin: '无法加入，请重试。',
  signedInAs: (email: string) => `已登录为 ${email}`,
  signOut: '退出登录',
  deleteAccount: '删除账号',
}
