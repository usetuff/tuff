import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: '每個清單都會成為一個專案，連同它的任務、狀態、標籤、子任務、檢查清單和留言。',
  key: 'ClickUp API 權杖',
  where: '在 ClickUp → Settings → Apps → API Token 中建立。權杖只用於這次匯入，匯入結束後就會刪除。',
  token: 'API 權杖',
  findLists: '尋找清單',
  next: '下一步',
  chooseAll: (name: string) => `選擇 ${name} 中的所有清單`,
  tooMany: '最多選擇 50 個清單。',
  pace: 'ClickUp 較低階的方案每小時大約可匯入 2,000 個任務。',
}
