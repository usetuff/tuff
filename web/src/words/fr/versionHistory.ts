import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'Historique des versions',
  current: 'Version actuelle',
  earliest: 'Plus ancienne version enregistrée',
  restoredFrom: (n: number) => `Restaurée depuis la version ${n}`,
  restore: 'Restaurer cette version',
  restoring: 'Restauration…',
  restored: 'Version restaurée',
  couldNotRestore: 'Impossible de restaurer cette version. Réessayez.',
  couldNotLoad: 'Impossible de charger l’historique des versions. Réessayez.',
  empty: 'Aucune version antérieure pour l’instant. Les versions sont enregistrées au fil des modifications.',
  emptyBody: 'Cette version est vide.',
}
