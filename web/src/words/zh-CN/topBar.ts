import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'

/* A role by the name a person reads: the glossary's. */
const ROLES: Record<string, string> = {
  owner: '所有者',
  admin: '管理员',
  member: '成员',
  guest: '访客',
  client: '客户',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: '主题：跟随系统',
  themeLight: '主题：浅色',
  themeDark: '主题：深色',
  back: '返回',
  notifications: '通知',
  unread: (n: number) => `通知，${n} 条未读`,
  newElsewhere: '其他工作区有新通知',
  newThere: '有新通知',
  domainStopped: '你的域名已停止工作',
  yourAccount: '你的账号',
  active: '在线',
  away: '离开',
  busy: '请勿打扰',
  accountSettings: '账号设置',
  help: '帮助',
  workspaceSettings: '工作区设置',
  opensAt: (where: string) => `在新标签页中打开 ${where}`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
