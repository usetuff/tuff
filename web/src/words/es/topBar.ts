import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'

/* A role by the name a person reads. The English is the role as the server
   says it; the Spanish is the glossary's, in the same lower case. */
const ROLES: Record<string, string> = {
  owner: 'propietario',
  admin: 'administrador',
  member: 'miembro',
  guest: 'invitado',
  client: 'cliente',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  back: 'Atrás',
  notifications: 'Notificaciones',
  unread: (n: number) => `Notificaciones, ${n} sin leer`,
  newElsewhere: 'Notificaciones nuevas en otro espacio de trabajo',
  newThere: 'Notificaciones nuevas',
  domainStopped: 'Tu dominio ha dejado de funcionar',
  yourAccount: 'Tu cuenta',
  active: 'Activo',
  away: 'Ausente',
  busy: 'No molestar',
  help: 'Ayuda',
  opensAt: (where: string) => `Abre ${where} en una pestaña nueva`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
