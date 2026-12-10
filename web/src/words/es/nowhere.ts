import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'No hay espacios de trabajo',
  body: 'Aún no formas parte de ningún espacio de trabajo.',
  create: 'Crear espacio de trabajo',
  cantCreate: 'Pide a alguien que te invite a su espacio de trabajo.',
  invited: 'Invitaciones',
  join: 'Unirse',
  fromEmail: (host: string) => `Usa el enlace del correo · ${host}`,
  joining: 'Uniéndote…',
  couldntJoin: 'No se pudo unir. Inténtalo de nuevo.',
  signedInAs: (email: string) => `Sesión iniciada como ${email}`,
  signOut: 'Cerrar sesión',
  deleteAccount: 'Eliminar cuenta',
}
