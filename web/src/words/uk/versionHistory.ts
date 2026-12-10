import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'Історія версій',
  current: 'Поточна версія',
  earliest: 'Найдавніша збережена версія',
  restoredFrom: (n: number) => `Відновлено з версії ${n}`,
  restore: 'Відновити цю версію',
  restoring: 'Відновлення…',
  restored: 'Версію відновлено',
  couldNotRestore: 'Не вдалося відновити цю версію. Спробуйте ще раз.',
  couldNotLoad: 'Не вдалося завантажити історію версій. Спробуйте ще раз.',
  empty: 'Попередніх версій поки немає. Версії зберігаються, коли документ редагують.',
  emptyBody: 'Ця версія порожня.',
}
