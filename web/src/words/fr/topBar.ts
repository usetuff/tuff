import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

/* A role by the name a person reads. The English is the role as the server
   says it; the French is the glossary's, in the same lower case. */
const ROLES: Record<string, string> = {
  owner: 'propriétaire',
  admin: 'administrateur',
  member: 'membre',
  guest: 'invité',
  client: 'client',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  back: 'Retour',
  notifications: 'Notifications',
  unread: (n: number) => `Notifications, ${n} ${one(n) ? 'non lue' : 'non lues'}`,
  newElsewhere: 'Nouvelles notifications dans un autre espace de travail',
  newThere: 'Nouvelles notifications',
  domainStopped: 'Votre domaine ne fonctionne plus',
  yourAccount: 'Votre compte',
  active: 'Actif',
  away: 'Absent',
  busy: 'Ne pas déranger',
  help: 'Aide',
  opensAt: (where: string) => `Ouvre ${where} dans un nouvel onglet`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
