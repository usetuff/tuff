import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

const ROLES_PT: Record<string, string> = {
  owner: 'proprietário',
  admin: 'administrador',
  member: 'membro',
  guest: 'convidado',
  client: 'cliente',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: 'Tema: segue o sistema',
  themeLight: 'Tema: claro',
  themeDark: 'Tema: escuro',
  back: 'Voltar',
  notifications: 'Notificações',
  unread: (n: number) => `Notificações, ${n} ${one(n) ? 'não lida' : 'não lidas'}`,
  newElsewhere: 'Novas notificações em outro espaço de trabalho',
  newThere: 'Novas notificações',
  domainStopped: 'Seu domínio parou de funcionar',
  yourAccount: 'Sua conta',
  active: 'Ativo',
  away: 'Ausente',
  busy: 'Não perturbe',
  accountSettings: 'Configurações da conta',
  help: 'Ajuda',
  workspaceSettings: 'Configurações do espaço de trabalho',
  opensAt: (where: string) => `Abre ${where} em uma nova aba`,
  role: (r: string | null | undefined) => (r ? (ROLES_PT[r] ?? r) : r),
}
