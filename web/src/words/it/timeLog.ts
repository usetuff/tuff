import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Apri il registro ore',
  back: 'Impostazioni',
  title: 'Registro ore',
  when: 'Date',
  thisWeek: 'Questa settimana',
  lastWeek: 'Settimana scorsa',
  thisMonth: 'Questo mese',
  lastMonth: 'Mese scorso',
  custom: 'Personalizzato',
  from: 'Dal',
  to: 'Al',
  total: 'Totale',
  people: 'Persone',
  everyone: 'Tutti',
  noTask: 'Nessuna attività',
  deletedTask: 'Attività eliminata',
  someone: 'Qualcuno',
  nothing: 'Nessun tempo registrato in queste date.',
  nothingTheirs: (name: string) => `${name} non ha registrato tempo in queste date.`,
  more: 'Mostra altro',
  couldNotLoad: 'Impossibile caricare il registro ore. Riprova.',
  onlyTheirs: (name: string) => `Mostra solo il tempo di ${name}`,
}
