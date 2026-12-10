import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: '未知系统',
  aBrowser: '浏览器',
  browserOn: (what: string, where: string) => `${where} 上的 ${what}`,
  probeTitle: '通知已开启',
  probeBody: '这是一条测试通知。',
}
