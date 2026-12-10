import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'Nessuna area di lavoro',
  body: 'Non fai ancora parte di nessuna area di lavoro.',
  create: 'Crea area di lavoro',
  cantCreate: 'Chiedi a qualcuno di invitarti nella sua area di lavoro.',
  invited: 'Inviti',
  join: 'Unisciti',
  fromEmail: (host: string) => `Usa il link dell’email · ${host}`,
  joining: 'Accesso in corso…',
  couldntJoin: 'Impossibile unirsi. Riprova.',
  signedInAs: (email: string) => `Accesso effettuato come ${email}`,
  signOut: 'Esci',
  deleteAccount: 'Elimina account',
}
