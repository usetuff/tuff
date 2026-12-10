import type * as en from '../offlineBand.js'
import type { Words } from '../../data/words.js'

export const OFFLINE_BAND: Words<typeof en.OFFLINE_BAND> = {
  backOnline: 'De nouveau en ligne',
  offline:
    'Vous êtes hors ligne. Voici ce que cet appareil a chargé en dernier. Les modifications ne pourront être enregistrées qu’une fois la connexion rétablie.',
  offlineShort: 'Vous êtes hors ligne. Rien ne peut être enregistré.',
}
