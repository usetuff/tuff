import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

/* "Modello", as Notion and Google Docs say it in Italian. */
export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Modelli',
  template: 'Modello',
  brief: 'Brief',
  meeting: 'Note della riunione',
  spec: 'Specifica',
  report: 'Report per il cliente',
  inProject: (name: string) => `In ${name}`,
  saveAsTemplate: 'Salva come modello',
  savedAsTemplate: 'Salvato come modello',
  noLongerTemplate: 'Non è più un modello',
  couldNotSave: 'Impossibile salvarlo come modello',
}
