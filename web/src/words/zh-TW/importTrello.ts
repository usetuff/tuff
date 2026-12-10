import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Trello 看板匯出檔',
  where: '在 Trello 中開啟看板選單 → 分享 → 匯出為 JSON，然後在這裡選擇該檔案。檔案只會在這個瀏覽器中讀取。',
  choose: '選擇檔案',
  reading: '正在讀取…',
  notBoard: '這不是 Trello 看板的匯出檔。',
  tooBig: '這個檔案超過 200 MB。',
  tooMany: '這個看板的卡片超過 20,000 張。',
  board: (cards: number, comments: number) => `${count(cards)} 張卡片，${count(comments)} 則留言`,
  archived: '匯入已封存的卡片',
  archivedHint: (n: number) => `${count(n)} 張已封存的卡片會放進名為 Archived 的清單。`,
  loses: '上傳的檔案會以連到卡片的連結命名。比 Trello 最近 1,000 筆操作更早的留言會留在 Trello。',
  hint: '看板會成為一個專案，連同它的清單、卡片及其編號、標籤、日期、檢查清單和留言。',
  sending: (n: number, of: number) => `正在匯入… ${count(n)} / ${count(of)}`,
  keepOpen: '匯入完成前請保持這個頁面開啟。',
}
