import type * as en from '../bytes.js'
import type { Words } from '../../data/words.js'

export const BYTES: Words<typeof en.BYTES> = {
  units: ['Բ', 'ԿԲ', 'ՄԲ', 'ԳԲ'],
  extFile: (ext: string) => `${ext} ֆայլ`,
  file: 'Ֆայլ',
}
