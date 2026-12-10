import type * as en from '../offlineBand.js'
import type { Words } from '../../data/words.js'

export const OFFLINE_BAND: Words<typeof en.OFFLINE_BAND> = {
  backOnline: 'Online novamente',
  offline:
    'Você está offline. Mostrando o que este dispositivo carregou por último. Não é possível salvar alterações até você se reconectar.',
  offlineShort: 'Você está offline. Não é possível salvar alterações.',
}
