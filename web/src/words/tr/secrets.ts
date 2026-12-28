import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Bu bir anahtara benziyor. Ajanlar ve projedeki herkes görecek.',
  inRoom: 'Bu bir anahtara benziyor. Ajanlar ve bu sohbetteki herkes görecek.',
  removeIt: 'Kaldır',
  sendAnyway: 'Yine de gönder',
  keepIt: 'Kalsın',
}
