import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Нагадування',
  remindMe: 'Нагадати мені',
  reminderSet: (when: string) => `Нагадування: ${when}`,
  noReminder: 'Нагадування не встановлено',
  remindMeAbout: (title: string) => `Нагадати мені про «${title}»`,
  laterToday: 'Пізніше сьогодні',
  tomorrow: 'Завтра',
  nextWeek: 'Наступного тижня',
  pick: 'Вибрати дату й час',
  date: 'Дата',
  time: 'Час',
  set: 'Встановити нагадування',
  remove: 'Прибрати нагадування',
  today: 'Сьогодні',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Цей час уже минув.',
  couldNotSet: 'Не вдалося встановити нагадування. Спробуйте ще раз.',
}
