import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

/* A role by the name a person reads. The English is the role as the server
   says it; the Ukrainian is the glossary's, in the same lower case. */
const ROLES: Record<string, string> = {
  owner: 'власник',
  admin: 'адміністратор',
  member: 'учасник',
  guest: 'гість',
  client: 'клієнт',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: 'Тема: як у системі',
  themeLight: 'Тема: світла',
  themeDark: 'Тема: темна',
  back: 'Назад',
  notifications: 'Сповіщення',
  unread: (n: number) => `Сповіщення, непрочитані: ${count(n)}`,
  newElsewhere: 'Нові сповіщення в іншому робочому просторі',
  newThere: 'Нові сповіщення',
  domainStopped: 'Ваш домен перестав працювати',
  yourAccount: 'Ваш акаунт',
  active: 'У мережі',
  away: 'Немає на місці',
  busy: 'Не турбувати',
  accountSettings: 'Налаштування акаунта',
  help: 'Довідка',
  workspaceSettings: 'Налаштування робочого простору',
  opensAt: (where: string) => `Відкриває ${where} у новій вкладці`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
