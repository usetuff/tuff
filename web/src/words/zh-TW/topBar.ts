import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'

/* A role by the name a person reads: the glossary's. */
const ROLES: Record<string, string> = {
  owner: '擁有者',
  admin: '管理員',
  member: '成員',
  guest: '訪客',
  client: '客戶',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: '主題：跟隨系統',
  themeLight: '主題：淺色',
  themeDark: '主題：深色',
  back: '返回',
  notifications: '通知',
  unread: (n: number) => `通知，${n} 則未讀`,
  newElsewhere: '其他工作區有新通知',
  newThere: '有新通知',
  domainStopped: '你的網域已停止運作',
  yourAccount: '你的帳號',
  active: '上線中',
  away: '離開',
  busy: '請勿打擾',
  accountSettings: '帳號設定',
  help: '說明',
  workspaceSettings: '工作區設定',
  opensAt: (where: string) => `在新分頁中開啟 ${where}`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
