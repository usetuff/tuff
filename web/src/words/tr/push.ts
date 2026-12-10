import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'bilinmeyen bir sistem',
  aBrowser: 'Bir tarayıcı',
  browserOn: (what: string, where: string) => `${what} (${where})`,
  probeTitle: 'Bildirimler açık',
  probeBody: 'Bu bir deneme bildirimidir.',
}
