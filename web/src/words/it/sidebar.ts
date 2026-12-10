import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Dirette',
  /* The place, every room — a project's tab is "Chat". */
  chat: 'Conversazioni',
  moreProjects: (n: number) => (one(n) ? `Un altro progetto` : `Altri ${n} progetti`),
  moreChats: (n: number) => (one(n) ? `Un’altra chat` : `Altre ${n} chat`),
  showInList: 'Mostra nell’elenco',
  hide: 'Nascondi',
  hidden: 'Nascoste',
  leaveChannel: 'Esci dal canale',
  leaveName: (room: string) => `Uscire da #${room}?`,
  leaveChosen: (room: string) => `Non vedrai più #${room}. Qualcuno nel canale può aggiungerti di nuovo.`,
  leaveOpen: (room: string) =>
    `#${room} resta aperto a tutti nel progetto. Passa in Altre chat e ricevi una notifica solo quando qualcuno ti menziona.`,
  leave: 'Esci',
  leaving: 'Uscita in corso…',
  cancel: 'Annulla',
  couldntLeave: 'Impossibile uscire. Riprova.',
  showLess: 'Mostra meno',
}
