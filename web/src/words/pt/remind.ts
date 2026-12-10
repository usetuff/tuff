import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Lembrete',
  remindMe: 'Lembrar-me',
  reminderSet: (when: string) => `Lembrete: ${when}`,
  noReminder: 'Nenhum lembrete definido',
  remindMeAbout: (title: string) => `Lembrar-me de ${title}`,
  laterToday: 'Mais tarde hoje',
  tomorrow: 'Amanhã',
  nextWeek: 'Próxima semana',
  pick: 'Escolher data e hora',
  date: 'Data',
  time: 'Hora',
  set: 'Definir lembrete',
  remove: 'Remover lembrete',
  today: 'Hoje',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Esse horário já passou.',
  couldNotSet: 'Não foi possível definir o lembrete. Tente novamente.',
}
