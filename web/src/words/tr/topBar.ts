import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

/* A role by the name a person reads. The English is the role as the server
   says it; the Turkish is the glossary's, in the same lower case. */
const ROLES: Record<string, string> = {
  owner: 'sahip',
  admin: 'yönetici',
  member: 'üye',
  guest: 'misafir',
  client: 'müşteri',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: 'Tema: sistemi izler',
  themeLight: 'Tema: açık',
  themeDark: 'Tema: koyu',
  back: 'Geri',
  notifications: 'Bildirimler',
  unread: (n: number) => `Bildirimler, ${count(n)} okunmamış`,
  newElsewhere: 'Başka bir çalışma alanında yeni bildirimler',
  newThere: 'Yeni bildirimler',
  domainStopped: 'Alan adınız çalışmayı durdurdu',
  yourAccount: 'Hesabınız',
  active: 'Etkin',
  away: 'Uzakta',
  busy: 'Rahatsız etmeyin',
  accountSettings: 'Hesap ayarları',
  help: 'Yardım',
  workspaceSettings: 'Çalışma alanı ayarları',
  opensAt: (where: string) => `Yeni sekmede açılır: ${where}`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
