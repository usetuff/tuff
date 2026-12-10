import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Recordatorio',
  remindMe: 'Recordarme',
  reminderSet: (when: string) => `Recordatorio: ${when}`,
  noReminder: 'Sin recordatorio',
  remindMeAbout: (title: string) => `Recordarme ${title}`,
  laterToday: 'Más tarde hoy',
  tomorrow: 'Mañana',
  nextWeek: 'La semana que viene',
  pick: 'Elegir fecha y hora',
  date: 'Fecha',
  time: 'Hora',
  set: 'Poner recordatorio',
  remove: 'Quitar recordatorio',
  today: 'Hoy',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Esa hora ya ha pasado.',
  couldNotSet: 'No se pudo poner el recordatorio. Inténtalo de nuevo.',
}
