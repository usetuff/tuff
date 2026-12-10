import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'Historial de versiones',
  current: 'Versión actual',
  earliest: 'Versión guardada más antigua',
  restoredFrom: (n: number) => `Restaurada desde la versión ${n}`,
  restore: 'Restaurar esta versión',
  restoring: 'Restaurando…',
  restored: 'Versión restaurada',
  couldNotRestore: 'No se pudo restaurar esta versión. Inténtalo de nuevo.',
  couldNotLoad: 'No se pudo cargar el historial de versiones. Inténtalo de nuevo.',
  empty: 'Aún no hay versiones anteriores. Las versiones se guardan a medida que se edita el documento.',
  emptyBody: 'Esta versión está vacía.',
}
