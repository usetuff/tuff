import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'sistem tidak dikenal',
  aBrowser: 'Browser',
  browserOn: (what: string, where: string) => `${what} di ${where}`,
  probeTitle: 'Notifikasi aktif',
  probeBody: 'Ini notifikasi uji coba.',
}
