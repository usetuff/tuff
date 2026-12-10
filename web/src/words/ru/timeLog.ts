import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Открыть учёт времени',
  back: 'Настройки',
  title: 'Учёт времени',
  when: 'Даты',
  thisWeek: 'Эта неделя',
  lastWeek: 'Прошлая неделя',
  thisMonth: 'Этот месяц',
  lastMonth: 'Прошлый месяц',
  custom: 'Свои даты',
  from: 'С',
  to: 'По',
  total: 'Всего',
  people: 'Люди',
  everyone: 'Все',
  noTask: 'Без задачи',
  deletedTask: 'Удалённая задача',
  someone: 'Кто-то',
  nothing: 'За эти даты время не записано.',
  nothingTheirs: (name: string) => `${name}: за эти даты время не записано.`,
  more: 'Показать ещё',
  couldNotLoad: 'Не удалось загрузить учёт времени. Попробуйте ещё раз.',
  onlyTheirs: (name: string) => `Показать только время: ${name}`,
}
