import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Հիշեցում',
  remindMe: 'Հիշեցնել',
  reminderSet: (when: string) => `Հիշեցում՝ ${when}`,
  noReminder: 'Առանց հիշեցման',
  remindMeAbout: (title: string) => `Հիշեցնել՝ ${title}`,
  laterToday: 'Այսօր ավելի ուշ',
  tomorrow: 'Վաղը',
  nextWeek: 'Հաջորդ շաբաթ',
  pick: 'Ընտրել ամսաթիվ և ժամ',
  date: 'Ամսաթիվ',
  time: 'Ժամ',
  set: 'Սահմանել հիշեցում',
  remove: 'Հեռացնել հիշեցումը',
  today: 'Այսօր',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Այդ ժամն արդեն անցել է։',
  couldNotSet: 'Չհաջողվեց սահմանել հիշեցումը։ Նորից փորձեք։',
}
