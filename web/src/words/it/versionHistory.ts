import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

/* As Google Documenti says it: *Cronologia delle versioni*. A version is feminine. */
export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'Cronologia delle versioni',
  current: 'Versione corrente',
  earliest: 'Prima versione salvata',
  restoredFrom: (n: number) => `Ripristinata dalla versione ${n}`,
  restore: 'Ripristina questa versione',
  restoring: 'Ripristino…',
  restored: 'Versione ripristinata',
  couldNotRestore: 'Impossibile ripristinare questa versione. Riprova.',
  couldNotLoad: 'Impossibile caricare la cronologia delle versioni. Riprova.',
  empty: 'Ancora nessuna versione precedente. Le versioni vengono salvate mentre il documento viene modificato.',
  emptyBody: 'Questa versione è vuota.',
}
