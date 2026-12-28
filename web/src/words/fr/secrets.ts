import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Cela ressemble à une clé. Les agents et toutes les personnes du projet la verront.',
  inRoom: 'Cela ressemble à une clé. Les agents et toutes les personnes de cette discussion la verront.',
  removeIt: 'La retirer',
  sendAnyway: 'Envoyer quand même',
  keepIt: 'La garder',
}
