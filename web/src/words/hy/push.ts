import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'անհայտ համակարգ',
  aBrowser: 'Դիտարկիչ',
  browserOn: (what: string, where: string) => `${what}, ${where}`,
  probeTitle: 'Ծանուցումները միացված են',
  probeBody: 'Սա փորձնական ծանուցում է։',
}
