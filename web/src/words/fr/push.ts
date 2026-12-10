import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'un système inconnu',
  aBrowser: 'Un navigateur',
  browserOn: (what: string, where: string) => `${what} sur ${where}`,
  probeTitle: 'Les notifications sont activées',
  probeBody: 'Ceci est une notification de test.',
}
