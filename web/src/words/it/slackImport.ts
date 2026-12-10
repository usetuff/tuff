import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

/* The help names Slack's own buttons, so its Italian is what Slack says in Italian. */
export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'In questa esportazione non ci sono canali.',
  notAnExport: 'Impossibile leggere questo file come esportazione di Slack. Usa il .zip di Importa ed esporta dati in Slack.',
  stopped: 'L’importazione si è interrotta a metà. I messaggi arrivati vengono mantenuti, ma il resto non può essere aggiunto qui.',
  attachedInSlack: (name: string) => `Allegato in Slack: ${name}`,
  importFromSlack: 'Importa da Slack',
  howTo: 'Come esportare da Slack',
  progress: (done: number, of: number, what: 'files' | 'messages') =>
    `${done} di ${of} ${what === 'files' ? 'file' : one(of) ? 'messaggio' : 'messaggi'}`,
  brings: 'Importa thread, nomi, orari e file.',
  import: 'Importa',
  days: (n: number) => (one(n) ? `${n} giorno` : `${n} giorni`),
  gotIt: 'Ho capito',
  freePlan:
    'Un’esportazione standard include solo i canali pubblici. I canali privati e i messaggi diretti richiedono un piano Slack a pagamento e l’approvazione di Slack per esportare tutte le conversazioni. Con il piano gratuito di Slack, l’esportazione copre gli ultimi 90 giorni di messaggi e file.',
  step1: 'Apri le impostazioni dell’area di lavoro',
  step1Said:
    'In Slack su un computer, fai clic su Amministratore nella barra laterale, poi su Impostazioni dell’area di lavoro. Solo i proprietari e gli amministratori dell’area di lavoro Slack possono farlo.',
  home: 'Home',
  dms: 'DM',
  admin: 'Amministratore',
  manageMembers: 'Gestisci membri',
  workspaceSettings: 'Impostazioni dell’area di lavoro',
  billing: 'Fatturazione',
  step2: 'Sicurezza → Importa ed esporta dati',
  step2Said: 'Le impostazioni dell’area di lavoro si aprono nel browser. Apri la scheda Sicurezza e fai clic su Importa ed esporta dati.',
  settings: 'Impostazioni',
  security: 'Sicurezza',
  permissions: 'Autorizzazioni',
  authentication: 'Autenticazione',
  importExport: 'Importa ed esporta dati',
  step3: 'Scegli le date e fai clic su Avvia esportazione',
  step3Said:
    'Nella scheda Esporta, scegli un intervallo di date o lascia Intera cronologia, poi fai clic su Avvia esportazione. Slack crea il file in background.',
  export: 'Esporta',
  dateRange: 'Intervallo di date: Intera cronologia ▾',
  startExport: 'Avvia esportazione',
  step4: 'Scarica il .zip',
  step4Said: 'Slack ti invia un’email quando è pronto. Apri il link nell’email e fai clic su Pronto per il download per salvare il .zip.',
  exportReady: '✉ La tua esportazione di Slack è pronta',
  workspaceExport: 'Esportazione dell’area di lavoro · .zip',
  readyForDownload: 'Pronto per il download',
  step5: 'Importalo qui',
  step5Said: 'Torna qui, fai clic su Importa da Slack, scegli il .zip, seleziona il canale e fai clic su Importa.',
  exampleChannel: '◉ #generale · 120 giorni',
}
