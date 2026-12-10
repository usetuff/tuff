import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Ogni lista diventa un progetto, con le sue attività, stati, tag, sottoattività, checklist e commenti.',
  key: 'Token API di ClickUp',
  where: 'Creane uno in ClickUp → Settings → Apps → API Token. Viene usato solo per questa importazione ed eliminato quando finisce.',
  token: 'Token API',
  findLists: 'Cerca liste',
  next: 'Avanti',
  chooseAll: (name: string) => `Scegli tutte le liste in ${name}`,
  tooMany: 'Scegli al massimo cinquanta liste.',
  pace: 'I piani più piccoli di ClickUp consentono circa 2.000 attività all’ora.',
}
