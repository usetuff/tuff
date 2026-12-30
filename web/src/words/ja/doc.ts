import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'

export const DOC: Words<typeof en.DOC> = {
  previous: '前へ',
  next: '次へ',
  markUp: '書き込む',
  arrow: '矢印',
  box: '枠',
  pen: 'ペン',
  addToReply: '返信に追加',
  markFailed: '画像を準備できませんでした。もう一度お試しください。',
  gone: (name: string) => `${name} — 利用できなくなりました`,
  privatePicture: '画像を表示できません',
  offline: (name: string) => `${name} — オフラインでは利用できません`,
  downloadName: (name: string) => `${name}をダウンロード`,
  download: 'ダウンロード',
  file: 'ファイル',
  couldNotShow: '表示できませんでした。',
  attachments: (n: number) => `添付ファイル${n}件`,
  downloadAll: 'すべてダウンロード',
  open: '開く',
}
