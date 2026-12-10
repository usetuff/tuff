import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

/* As Todoist, Asana and Gmail's snooze say it in Italian: *Promemoria*,
 *Più tardi oggi*, *Settimana prossima*, *Scegli data e ora*. */
export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Promemoria',
  remindMe: 'Ricordamelo',
  reminderSet: (when: string) => `Promemoria: ${when}`,
  noReminder: 'Nessun promemoria',
  remindMeAbout: (title: string) => `Ricordami: ${title}`,
  laterToday: 'Più tardi oggi',
  tomorrow: 'Domani',
  nextWeek: 'Settimana prossima',
  pick: 'Scegli data e ora',
  date: 'Data',
  time: 'Ora',
  set: 'Imposta promemoria',
  remove: 'Rimuovi promemoria',
  today: 'Oggi',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Quest’ora è già passata.',
  couldNotSet: 'Impossibile impostare il promemoria. Riprova.',
}
