import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'неизвестная система',
  aBrowser: 'Браузер',
  browserOn: (what: string, where: string) => `${what}, ${where}`,
  probeTitle: 'Уведомления включены',
  probeBody: 'Это тестовое уведомление.',
}
