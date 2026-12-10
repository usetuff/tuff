import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: 'um sistema desconhecido',
  aBrowser: 'Um navegador',
  browserOn: (what: string, where: string) => `${what} no ${where}`,
  probeTitle: 'As notificações estão ativadas',
  probeBody: 'Esta é uma notificação de teste.',
}
