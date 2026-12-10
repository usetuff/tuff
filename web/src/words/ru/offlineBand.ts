import type * as en from '../offlineBand.js'
import type { Words } from '../../data/words.js'

export const OFFLINE_BAND: Words<typeof en.OFFLINE_BAND> = {
  backOnline: 'Подключение восстановлено',
  offline: 'Нет подключения. Показано то, что это устройство загрузило последним. Изменения не сохранятся, пока подключение не вернётся.',
  offlineShort: 'Нет подключения. Изменения не сохранятся.',
}
