import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: '転送',
  head: 'メッセージを転送',
  find: 'チャンネルまたは人',
  channels: 'チャンネル',
  people: 'メンバー',
  nothing: 'その名前では見つかりません。',
  note: 'メモを追加',
  closed: 'このメッセージは非公開の会話のものです。',
  oneWillRead: (who: string) => `${who}さんがこのメッセージを読み、ファイルを開けるようになります。`,
  oneWillReadOnly: (who: string) => `${who}さんがこのメッセージを読めるようになります。`,
  everyoneWillRead: (where: string) => `${where}の全員がこのメッセージを読み、ファイルを開けるようになります。`,
  everyoneWillReadOnly: (where: string) => `${where}の全員がこのメッセージを読めるようになります。`,
  sent: (where: string) => `${where}に転送しました`,
  forwarded: '転送済み',
  from: (where: string) => `${where}から`,
  fromDirect: 'ダイレクトメッセージから',
  full: 'ワークスペースの容量が不足しているため、ファイルを送信できません。',
  failed: 'メッセージを転送できませんでした。もう一度お試しください。',
}
