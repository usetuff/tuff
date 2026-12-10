import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: '沒有工作區',
  body: '你還沒有加入任何工作區。',
  create: '建立工作區',
  cantCreate: '請別人邀請你加入他們的工作區。',
  invited: '邀請',
  join: '加入',
  fromEmail: (host: string) => `使用電子郵件中的連結 · ${host}`,
  joining: '正在加入…',
  couldntJoin: '無法加入，請再試一次。',
  signedInAs: (email: string) => `目前登入身分：${email}`,
  signOut: '登出',
  deleteAccount: '刪除帳號',
}
