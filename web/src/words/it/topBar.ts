import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'

/* A role by the name a person reads, in the glossary's lower case. */
const ROLES: Record<string, string> = {
  owner: 'proprietario',
  admin: 'amministratore',
  member: 'membro',
  guest: 'ospite',
  client: 'cliente',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: 'Tema: come il sistema',
  themeLight: 'Tema: chiaro',
  themeDark: 'Tema: scuro',
  back: 'Indietro',
  notifications: 'Notifiche',
  unread: (n: number) => `Notifiche, ${n} da leggere`,
  newElsewhere: 'Nuove notifiche in un’altra area di lavoro',
  newThere: 'Nuove notifiche',
  domainStopped: 'Il tuo dominio ha smesso di funzionare',
  yourAccount: 'Il tuo account',
  active: 'Attivo',
  away: 'Assente',
  busy: 'Non disturbare',
  accountSettings: 'Impostazioni dell’account',
  help: 'Aiuto',
  workspaceSettings: 'Impostazioni dell’area di lavoro',
  opensAt: (where: string) => `Apre ${where} in una nuova scheda`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
