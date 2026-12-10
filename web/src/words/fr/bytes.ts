import type * as en from '../bytes.js'
import type { Words } from '../../data/words.js'

export const BYTES: Words<typeof en.BYTES> = {
  units: ['o', 'Ko', 'Mo', 'Go'],
  extFile: (ext: string) => `Fichier ${ext}`,
  file: 'Fichier',
}
