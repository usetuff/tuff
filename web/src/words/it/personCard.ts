import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

/* Tasks (attività) are feminine. */
export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `Informazioni su ${name}`,
  openTheirPage: 'Apri la sua pagina in Persone e agenti',
  couldNotLoad: 'Impossibile caricare questo profilo.',
  removed: 'Non fa più parte di quest’area di lavoro',
  removedSays: 'I suoi messaggi e le sue attività restano dov’erano. Non può accedere a quest’area di lavoro.',
  localTime: (clock: string) => `${clock} ora locale`,
  message: 'Scrivi',
  projectsYouShare: 'Progetti in comune',
  nOpen: (n: number) => `${n} ${one(n) ? 'aperta' : 'aperte'}`,
  nOverdue: (n: number) => `${n} in ritardo`,
  nDone: (n: number) => `${n} ${one(n) ? 'completata' : 'completate'} in 30 giorni`,
  assignedTo: (self: boolean, name: string, n: number) =>
    `${self ? 'Assegnate a te' : `Assegnate a ${name}`} · ${n} ${one(n) ? 'aperta' : 'aperte'}`,
}
