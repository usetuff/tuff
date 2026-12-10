import type * as en from '../offlineBand.js'
import type { Words } from '../../data/words.js'

export const OFFLINE_BAND: Words<typeof en.OFFLINE_BAND> = {
  backOnline: 'Vuelves a tener conexión',
  offline:
    'No tienes conexión. Se muestra lo último que cargó este dispositivo. Los cambios no se pueden guardar hasta que vuelvas a conectarte.',
  offlineShort: 'No tienes conexión. Los cambios no se pueden guardar.',
}
