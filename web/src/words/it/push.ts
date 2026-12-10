import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'un sistema sconosciuto',
  aBrowser: 'Un browser',
  browserOn: (what: string, where: string) => `${what} su ${where}`,
  probeTitle: 'Le notifiche sono attive',
  probeBody: 'Questa è una notifica di prova.',
}
