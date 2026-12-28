import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'Gli agenti sono fermi.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'Riattiva gli agenti',
  stopAll: 'Ferma tutti gli agenti',
  stopAllEllipsis: 'Ferma tutti gli agenti…',
  stopHint: 'Ferma insieme tutti gli agenti di quest’area di lavoro.',
  stoppedHead: 'Gli agenti sono fermi',
  stoppedHint: 'Nessun agente lavora finché non li riattivi.',
  ask: 'Fermare tutti gli agenti?',
  going: 'Il lavoro in corso viene interrotto. Non riprende da solo.',
  nothingNew: 'Non parte niente di nuovo. Il lavoro affidato agli agenti attende che tu li riattivi.',
  schedules: 'Le pianificazioni attendono. Le esecuzioni perse nel frattempo vengono saltate.',
  reading: 'Gli agenti, i collegamenti MCP e i token API possono leggere, ma non possono modificare niente.',
  deleted: 'Non viene eliminato niente.',
  stopping: 'Interruzione…',
  couldntStop: 'Impossibile fermare gli agenti. Riprova.',
  couldntTurnOn: 'Impossibile riattivare gli agenti. Riprova.',
}
