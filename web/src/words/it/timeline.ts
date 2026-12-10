import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

/* The dates come in as *12 ott*; "dal … al …" would need *all’8*, so the
   span is written with a dash, and a single date after a colon. */
export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Sequenza temporale',
  scale: 'Scala',
  weeks: 'Settimane',
  months: 'Mesi',
  today: 'Oggi',
  namesWidth: 'Larghezza dei nomi delle attività',
  fold: (list: string) => `Comprimi ${list}`,
  unfold: (list: string) => `Espandi ${list}`,
  span: (title: string, from: string, to: string) => `${title}, ${from} – ${to}`,
  clearDates: 'Rimuovi le date',
  showDates: (day: string) => `Mostra le date · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, scadenza: ${day}`,
  startOnly: (title: string, day: string) => `${title}, inizio: ${day}`,
}
