import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'

/* A role by the name a person reads. The English is the role as the server
   says it; the Armenian is the glossary's, in the same lower case. */
const ROLES: Record<string, string> = {
  owner: 'սեփականատեր',
  admin: 'ադմինիստրատոր',
  member: 'անդամ',
  guest: 'հյուր',
  client: 'հաճախորդ',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: 'Թեմա՝ ինչպես համակարգում',
  themeLight: 'Թեմա՝ բաց',
  themeDark: 'Թեմա՝ մուգ',
  back: 'Հետ',
  notifications: 'Ծանուցումներ',
  unread: (n: number) => `Ծանուցումներ, ${n} չկարդացված`,
  newElsewhere: 'Նոր ծանուցումներ այլ աշխատանքային տարածքում',
  newThere: 'Նոր ծանուցումներ',
  domainStopped: 'Ձեր դոմենը դադարել է աշխատել',
  yourAccount: 'Ձեր հաշիվը',
  active: 'Ակտիվ',
  away: 'Բացակա',
  busy: 'Չանհանգստացնել',
  accountSettings: 'Հաշվի կարգավորումներ',
  help: 'Օգնություն',
  workspaceSettings: 'Աշխատանքային տարածքի կարգավորումներ',
  opensAt: (where: string) => `Բացում է ${where} նոր ներդիրում`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
