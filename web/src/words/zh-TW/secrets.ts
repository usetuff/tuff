import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: '這看起來像一個金鑰。代理程式和專案中的所有人都會看到它。',
  inRoom: '這看起來像一個金鑰。代理程式和此聊天中的所有人都會看到它。',
  removeIt: '移除',
  sendAnyway: '仍要傳送',
  keepIt: '保留',
}
