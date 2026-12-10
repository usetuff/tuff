import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

/* As Slack and Gmail say it in Italian: *Programma messaggio*, *Orario
   personalizzato*, *Invia ora*. */
export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Programma messaggio',
  later: 'Programma per dopo',
  tomorrowAt: (time: string) => `Domani alle ${time}`,
  mondayAt: (time: string) => `Lunedì alle ${time}`,
  custom: 'Orario personalizzato',
  set: 'Programma',
  heading: 'Programmati',
  sends: (when: string) => `Invio: ${when}`,
  sendNow: 'Invia ora',
  edit: 'Modifica',
  reschedule: 'Cambia orario',
  remove: 'Elimina',
  seeAll: (n: number) => `Vedi tutti (${n})`,
  notSent: 'Non inviato',
  roomLost: 'Non puoi inviare messaggi in quella chat.',
  threadLost: 'Il messaggio a cui risponde è stato eliminato.',
  failed: 'Non è stato possibile inviarlo.',
  goneRoom: 'Una chat di cui non fai più parte',
  inThread: 'Risposta in un thread',
  past: 'Quest’ora è già passata.',
  couldNot: 'Impossibile programmare il messaggio. Riprova.',
  couldNotSend: 'Impossibile inviare il messaggio. Riprova.',
}
