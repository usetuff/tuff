import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Canali vuoti',
  nobody: 'Nessuno è in questo canale',
  open: 'Apri al progetto',
  remove: 'Elimina',
  reveals: (project: string) => `Tutti in ${project} vedranno i messaggi e i file di questo canale.`,
  cancel: 'Annulla',
  failed: 'Impossibile modificare il canale. Riprova.',
}
