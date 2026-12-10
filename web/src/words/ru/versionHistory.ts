import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'История версий',
  current: 'Текущая версия',
  earliest: 'Самая ранняя сохранённая версия',
  restoredFrom: (n: number) => `Восстановлена из версии ${n}`,
  restore: 'Восстановить эту версию',
  restoring: 'Восстановление…',
  restored: 'Версия восстановлена',
  couldNotRestore: 'Не удалось восстановить версию. Попробуйте ещё раз.',
  couldNotLoad: 'Не удалось загрузить историю версий. Попробуйте ещё раз.',
  empty: 'Более ранних версий пока нет. Версии сохраняются по мере изменения документа.',
  emptyBody: 'Эта версия пустая.',
}
