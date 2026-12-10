import type * as en from '../runWindow.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const RUN_WINDOW: Words<typeof en.RUN_WINDOW> = {
  open: (name: string) => `Apri l’esecuzione di ${name}`,
  title: (name: string) => `Esecuzione di ${name}`,
  close: 'Chiudi',
  passedBy: (name: string) => `Spostata nella sua lista da ${name}`,
  unblockedBy: (name: string) => `Sbloccata da ${name}`,
  messageFrom: (name: string) => `Messaggio di ${name}`,
  startedAt: (when: string) => `Avviata ${when}`,
  took: (time: string) => `Durata: ${time}`,
  going: (time: string) => `Al lavoro da ${time}`,
  on: (machine: string) => `su ${machine}`,
  files: (n: number) => (one(n) ? `${n} file modificato` : `${n} file modificati`),
  commands: (n: number) => (one(n) ? `${n} comando` : `${n} comandi`),
  showFiles: 'Mostra i file modificati',
  showCommands: 'Mostra i comandi eseguiti',
  model: 'Modello',
  tools: 'Strumenti',
  show: 'Mostra',
  all: 'Tutto',
  messages: 'Messaggi',
  toolsFilter: 'Strumenti',
  filesFilter: 'File',
  commandsFilter: 'Comandi',
  errors: 'Errori',
  find: 'Cerca in questa esecuzione',
  someOf: (n: number, of: number) => `${n} di ${of} passaggi`,
  noMatch: 'Nessun passaggio corrispondente.',
  showAll: (n: number) => `Mostra tutte le ${n} righe`,
  showLess: 'Mostra meno',
}
