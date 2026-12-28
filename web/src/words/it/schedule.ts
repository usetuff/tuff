import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

/* A run (esecuzione) and a trial (prova) are feminine. */
export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Pianificazione',
  none: 'Non pianificata',
  scheduleOf: (what: string) => `Pianificazione di ${what}`,
  at: 'Alle',
  time: 'Ora',
  hourly: 'Poi ogni ora',
  takeOff: 'Non eseguire a un orario',
  next: (when: string) => `Prossima esecuzione: ${when}`,
  setBy: (name: string) => `Impostata da ${name}`,
  paused: 'In pausa. Imposta di nuovo l’orario per riavviarla.',
  stopped: (n: number) => `Interrotta dopo ${n} esecuzioni non riuscite di fila. Imposta di nuovo l’orario per riavviarla.`,
  checksIn: (name: string) => `${name} lo farà la prossima volta che controlla le sue attività.`,
  setUpRunner: 'Configura un runner',
  inRepeat: (said: string) => `Pianificazione: ${said}`,
  runNow: 'Esegui ora',
  runNowOf: (what: string) => `Esegui ${what} ora`,
  ran: 'Avviata. Il suo agente la prenderà a breve.',
  tooSoon: 'È stata eseguita meno di 15 minuti fa. Riprova più tardi.',
  couldntRun: 'Impossibile eseguirla. Riprova.',
  agentPaused: 'Il suo agente è in pausa su questa attività. Premi Riprendi per farlo continuare.',
  tryRun: 'Prova',
  tryRunOf: (what: string) => `Prova ${what}: l’agente non modifica niente e dice cosa farebbe`,
  tried: 'Prova avviata. Il suo agente dirà cosa farebbe, senza modificare niente.',
  cantTry: 'Nessun agente qui può fare una prova ora. Forse uno sta già lavorando su questa attività.',
  couldntTry: 'Impossibile avviare la prova. Riprova.',
  scheduledBy: (name: string) => `Pianificata · da ${name}`,
  runNowBy: (name: string) => `Eseguita ora da ${name}`,
  tryRunBy: (name: string) => `Prova di ${name}`,
  wouldDo: 'Cosa farebbe',
  wouldDoSeen: 'Chiunque possa vedere questa attività può leggerlo.',
  trialGaveWay: 'Interrotta: un’esecuzione reale ha preso il suo posto',
  trialUnsupported: 'La sua CLI non può fare una prova',
  trialNoToken: 'La prova non ha potuto ottenere l’accesso in sola lettura',
  missed: 'Saltata: il suo runner non era collegato',
  skipped: 'Saltata',
  /* *Tutti i giorni feriali alle 09:00*, *all’01:00* — one o'clock takes the singular. */
  said: (at: TimeWords): string => {
    const one = at.clock.startsWith('01:')
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Ogni ora'
      const every = at.hours === 1 ? 'ogni ora' : `ogni ${at.hours} ore`
      return `${at.days}, ${every} ${one ? 'dall’' : 'dalle '}${at.time}`
    }
    return `${at.days} ${one ? 'all’' : 'alle '}${at.time}`
  },
}
