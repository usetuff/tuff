import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'un sistema desconocido',
  aBrowser: 'Un navegador',
  browserOn: (what: string, where: string) => `${what} en ${where}`,
  probeTitle: 'Las notificaciones están activadas',
  probeBody: 'Esta es una notificación de prueba.',
}
