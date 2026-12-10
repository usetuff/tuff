import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Cerca nella cronologia',
  all: 'Tutto',
  noneMatch: (words: string) => `Nessuna voce corrisponde a “${words}”.`,
  noneIn: (tab: string) => `Ancora nessuna voce in ${tab}.`,
  emptyBody: 'Tutto ciò che succede in questo progetto compare qui, con chi l’ha fatto e quando.',
  showMore: 'Mostra altro',
}
