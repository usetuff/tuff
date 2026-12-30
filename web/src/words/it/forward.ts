import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Inoltra',
  head: 'Inoltra messaggio',
  find: 'Canale o persona',
  channels: 'Canali',
  people: 'Persone',
  nothing: 'Niente e nessuno con questo nome.',
  note: 'Aggiungi una nota',
  closed: 'Questo messaggio viene da una conversazione privata.',
  oneWillRead: (who: string) => `${who} potrà leggere questo messaggio e aprire i suoi file.`,
  oneWillReadOnly: (who: string) => `${who} potrà leggere questo messaggio.`,
  everyoneWillRead: (where: string) => `Tutti in ${where} potranno leggere questo messaggio e aprire i suoi file.`,
  everyoneWillReadOnly: (where: string) => `Tutti in ${where} potranno leggere questo messaggio.`,
  sent: (where: string) => `Inoltrato a ${where}`,
  forwarded: 'Inoltrato',
  from: (where: string) => `Da ${where}`,
  fromDirect: 'Da un messaggio diretto',
  full: 'Lo spazio di archiviazione è esaurito, quindi i file non possono essere inviati.',
  failed: 'Impossibile inoltrare il messaggio. Riprova.',
}
