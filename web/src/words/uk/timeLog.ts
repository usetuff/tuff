import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Відкрити облік часу',
  back: 'Налаштування',
  title: 'Облік часу',
  when: 'Дати',
  thisWeek: 'Цей тиждень',
  lastWeek: 'Минулий тиждень',
  thisMonth: 'Цей місяць',
  lastMonth: 'Минулий місяць',
  custom: 'Інші дати',
  from: 'З',
  to: 'По',
  total: 'Усього',
  people: 'Люди',
  everyone: 'Усі',
  noTask: 'Без завдання',
  deletedTask: 'Видалене завдання',
  someone: 'Хтось',
  nothing: 'За ці дати час не записано.',
  nothingTheirs: (name: string) => `${name}: за ці дати час не записано.`,
  more: 'Показати більше',
  couldNotLoad: 'Не вдалося завантажити облік часу. Спробуйте ще раз.',
  onlyTheirs: (name: string) => `Показати лише час: ${name}`,
}
