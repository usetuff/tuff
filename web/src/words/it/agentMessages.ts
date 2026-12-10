import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'Aggiungi al lavoro in corso',
  nowHint: (name: string) => `${name} lo legge tra un passaggio e l’altro`,
  next: 'Prossima esecuzione',
  nextHint: (name: string) => `${name} lo legge quando finisce questa esecuzione`,
  restart: 'Riavvia',
  restartHint: 'Interrompe questa esecuzione e ricomincia con il tuo messaggio',
  notSent: (name: string) => `Non inviato a ${name}`,
  notSentHint: 'Solo un commento. Non arriva all’agente a meno che tu non lo menzioni.',
  how: (name: string) => `Come lo riceve ${name}`,
  waitingFor: (name: string) => `In attesa della prossima esecuzione di ${name}`,
  sentWhenContinues: 'Inviato quando riprende',
  edit: 'Modifica',
  remove: 'Rimuovi',
  couldntRemove: 'Impossibile rimuoverlo. Riprova.',
  sent: (name: string) => `Inviato a ${name}`,
  waits: (name: string) => `Attende la prossima esecuzione di ${name}`,
  restarting: (name: string) => `${name} ripartirà con questo messaggio`,
  got: (name: string) => `${name} l’ha ricevuto`,
  removed: (name: string) => `Rimosso dalla coda di ${name}`,
}
