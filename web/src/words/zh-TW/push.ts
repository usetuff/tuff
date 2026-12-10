import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: '不明系統',
  aBrowser: '瀏覽器',
  browserOn: (what: string, where: string) => `${where} 上的 ${what}`,
  probeTitle: '通知已開啟',
  probeBody: '這是一則測試通知。',
}
