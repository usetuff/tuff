import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Isso parece uma chave. Os agentes e todos no projeto vão vê-la.',
  inRoom: 'Isso parece uma chave. Os agentes e todos nesta conversa vão vê-la.',
  removeIt: 'Remover',
  sendAnyway: 'Enviar mesmo assim',
  keepIt: 'Manter',
}
