import { say } from '../data/words.js'

/** The band across the top when the server can't be reached — `ui/OfflineBand.tsx`. */
export const OFFLINE_BAND = say('offlineBand', 'OFFLINE_BAND', {
  backOnline: 'Back online',
  offline: 'You’re offline. Showing what this device last loaded. Changes can’t be saved until you reconnect.',
  offlineShort: 'You’re offline. Changes can’t be saved.',
})
