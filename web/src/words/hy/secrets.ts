import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Սա նման է բանալու։ Այն կտեսնեն գործակալները և նախագծի բոլոր մարդիկ։',
  inRoom: 'Սա նման է բանալու։ Այն կտեսնեն գործակալները և այս զրույցի բոլոր մարդիկ։',
  removeIt: 'Հանել',
  sendAnyway: 'Միևնույն է, ուղարկել',
  keepIt: 'Թողնել',
}
