import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'

/* A role by the name a person reads. The English is the role as the server
   says it; the Russian is the glossary's, in the same lower case. */
const ROLES: Record<string, string> = {
  owner: 'владелец',
  admin: 'администратор',
  member: 'участник',
  guest: 'гость',
  client: 'клиент',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: 'Тема: как в системе',
  themeLight: 'Тема: светлая',
  themeDark: 'Тема: тёмная',
  back: 'Назад',
  notifications: 'Уведомления',
  unread: (n: number) => `Уведомления, непрочитанных: ${n}`,
  newElsewhere: 'Новые уведомления в другом рабочем пространстве',
  newThere: 'Новые уведомления',
  domainStopped: 'Ваш домен перестал работать',
  yourAccount: 'Ваш аккаунт',
  active: 'В сети',
  away: 'Отошёл(ла)',
  busy: 'Не беспокоить',
  accountSettings: 'Настройки аккаунта',
  help: 'Справка',
  workspaceSettings: 'Настройки рабочего пространства',
  opensAt: (where: string) => `Откроет ${where} в новой вкладке`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
