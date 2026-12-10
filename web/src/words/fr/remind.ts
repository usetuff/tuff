import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Rappel',
  remindMe: 'Me rappeler',
  reminderSet: (when: string) => `Rappel\u202f: ${when}`,
  noReminder: 'Aucun rappel',
  remindMeAbout: (title: string) => `Me rappeler ${title}`,
  laterToday: 'Plus tard dans la journée',
  tomorrow: 'Demain',
  nextWeek: 'Semaine prochaine',
  pick: 'Choisir une date et une heure',
  date: 'Date',
  time: 'Heure',
  set: 'Définir le rappel',
  remove: 'Supprimer le rappel',
  today: 'Aujourd’hui',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Cette heure est déjà passée.',
  couldNotSet: 'Impossible de définir le rappel. Réessayez.',
}
