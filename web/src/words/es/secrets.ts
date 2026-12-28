import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Esto parece una clave. Los agentes y todas las personas del proyecto la verán.',
  inRoom: 'Esto parece una clave. Los agentes y todas las personas de esta conversación la verán.',
  removeIt: 'Quitarla',
  sendAnyway: 'Enviar de todos modos',
  keepIt: 'Dejarla',
}
