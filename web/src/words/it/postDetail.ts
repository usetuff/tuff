import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Torna ad Annunci',
  subscribe: 'Segui',
  subscribed: 'Seguito',
  gone: 'Questo annuncio non è disponibile. Potrebbe essere stato eliminato o trovarsi in un progetto di cui non fai parte.',
  unsaved: 'Impossibile salvare. Riprova: le tue modifiche sono ancora qui.',
  more: 'Altro',
  linkCopied: 'Link copiato',
  couldNotCopy: 'Impossibile copiare il link',
  copyLink: 'Copia link',
  deletePost: 'Elimina annuncio',
  editPost: 'Modifica annuncio',
  doneEditing: 'Fine',
  deleteTheirs: (who: string) => `Eliminare l’annuncio di ${who} per tutti? Potrai annullare subito dopo.`,
  deleted: (title: string) => `Eliminato: ${title}`,
  keep: 'Annulla',
  deleteIt: 'Elimina',
  asked: (schedule: string) => ` · richiesto ${schedule}`,
  whatAbout: 'Di cosa si tratta?',
  nothingWritten: 'Ancora niente di scritto.',
  draft: 'Bozza',
  publish: 'Pubblica',
  draftOnlyYou: 'Solo tu puoi vedere questa bozza',
  couldNotPublish: 'Impossibile pubblicare. Riprova.',
}
