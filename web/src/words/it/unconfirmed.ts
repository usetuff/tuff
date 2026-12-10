import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: 'Controlla le tue aree di lavoro',
  body: 'Il tuo account è entrato in queste aree di lavoro prima che confermassi la tua email. Se non è stata opera tua, qualcun altro ha usato il tuo account lì, e quello che ha pubblicato mostra il tuo nome.',
  hint: 'Unisciti a quelle che conosci. Esci dalle altre.',
  join: 'Unisciti',
  leave: 'Esci',
  owner: 'Sei il proprietario di questa area di lavoro.',
  couldntSave: 'Impossibile salvare. Riprova.',
}
