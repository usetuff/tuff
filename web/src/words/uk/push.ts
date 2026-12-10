import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'невідома система',
  aBrowser: 'Браузер',
  browserOn: (what: string, where: string) => `${what} на ${where}`,
  probeTitle: 'Сповіщення ввімкнено',
  probeBody: 'Це тестове сповіщення.',
}
