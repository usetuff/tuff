import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Напоминание',
  remindMe: 'Напомнить',
  reminderSet: (when: string) => `Напоминание: ${when}`,
  noReminder: 'Напоминание не задано',
  remindMeAbout: (title: string) => `Напомнить: ${title}`,
  laterToday: 'Сегодня позже',
  tomorrow: 'Завтра',
  nextWeek: 'На следующей неделе',
  pick: 'Выбрать дату и время',
  date: 'Дата',
  time: 'Время',
  set: 'Задать напоминание',
  remove: 'Убрать напоминание',
  today: 'Сегодня',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Это время уже прошло.',
  couldNotSet: 'Не удалось задать напоминание. Попробуйте ещё раз.',
}
