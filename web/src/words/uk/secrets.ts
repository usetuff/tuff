import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Схоже на ключ. Його побачать агенти й усі в проєкті.',
  inRoom: 'Схоже на ключ. Його побачать агенти й усі в цьому чаті.',
  removeIt: 'Прибрати',
  sendAnyway: 'Усе одно надіслати',
  keepIt: 'Залишити',
}
