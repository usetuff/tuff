import type * as en from '../offlineBand.js'
import type { Words } from '../../data/words.js'

export const OFFLINE_BAND: Words<typeof en.OFFLINE_BAND> = {
  backOnline: '已恢复连接',
  offline: '你已离线。这里显示的是此设备上次加载的内容。恢复连接前无法保存更改。',
  offlineShort: '你已离线，无法保存更改。',
}
