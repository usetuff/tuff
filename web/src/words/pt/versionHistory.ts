import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'Histórico de versões',
  current: 'Versão atual',
  earliest: 'Versão salva mais antiga',
  restoredFrom: (n: number) => `Restaurada da versão ${n}`,
  restore: 'Restaurar esta versão',
  restoring: 'Restaurando…',
  restored: 'Versão restaurada',
  couldNotRestore: 'Não foi possível restaurar esta versão. Tente novamente.',
  couldNotLoad: 'Não foi possível carregar o histórico de versões. Tente novamente.',
  empty: 'Nenhuma versão anterior ainda. As versões são salvas conforme o documento é editado.',
  emptyBody: 'Esta versão está vazia.',
}
