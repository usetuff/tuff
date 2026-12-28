import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'To wygląda na klucz. Zobaczą go agenci i wszyscy w projekcie.',
  inRoom: 'To wygląda na klucz. Zobaczą go agenci i wszyscy w tej rozmowie.',
  removeIt: 'Usuń',
  sendAnyway: 'Wyślij mimo to',
  keepIt: 'Zostaw',
}
