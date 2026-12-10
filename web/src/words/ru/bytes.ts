import type * as en from '../bytes.js'
import type { Words } from '../../data/words.js'

export const BYTES: Words<typeof en.BYTES> = {
  units: ['Б', 'КБ', 'МБ', 'ГБ'],
  extFile: (ext: string) => `Файл ${ext}`,
  file: 'Файл',
}
