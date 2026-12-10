import type * as en from '../offlineBand.js'
import type { Words } from '../../data/words.js'

export const OFFLINE_BAND: Words<typeof en.OFFLINE_BAND> = {
  backOnline: 'Di nuovo online',
  offline:
    'Sei offline. Viene mostrato ciò che questo dispositivo ha caricato l’ultima volta. Le modifiche non possono essere salvate finché non ti riconnetti.',
  offlineShort: 'Sei offline. Le modifiche non possono essere salvate.',
}
