import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'キーのようです。エージェントとプロジェクトの全員に表示されます。',
  inRoom: 'キーのようです。エージェントとこのチャットの全員に表示されます。',
  removeIt: '削除',
  sendAnyway: 'このまま送信',
  keepIt: '残す',
}
