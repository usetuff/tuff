import type * as en from '../new.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const NEW: Words<typeof en.NEW> = {
  projectName: 'Nome del progetto',
  waitingForUpload: 'In attesa che finisca il caricamento…',
  toCreate: '⌘↵ per creare',
  theNewTask: 'la nuova attività',
  taskTitle: 'Titolo dell’attività',
  noList: 'Nessuna lista',
  noOne: 'Nessuno',
  labels: (n: number) => (one(n) ? `${n} etichetta` : `${n} etichette`),
  dueOfNewTask: 'Data di scadenza della nuova attività',
  startOfNewTask: 'Data di inizio della nuova attività',
  postTitle: 'Titolo dell’annuncio',
  writePost: 'Scrivi il tuo annuncio…',
  post: 'Pubblica',
  saveDraft: 'Salva bozza',
  toPost: '⌘↵ per pubblicare',
  createMore: 'Creane altre',
  taskCreated: 'Attività creata',
  openIt: 'Apri',
  startFrom: 'Inizia da un modello',
  noTemplates: 'Ancora nessun modello',
  noTemplatesHint: 'Salva un’attività come modello dal suo menu ⋯.',
  templateOptions: (name: string) => `Opzioni per ${name}`,
  templateName: 'Nome del modello',
  rename: 'Rinomina',
  deleteTemplate: 'Elimina modello',
  addsSubtasks: (n: number) => `Aggiunge ${n} sottoattività`,
}
