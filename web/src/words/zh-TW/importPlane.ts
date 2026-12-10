import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: '每個專案都會連同它的工作項目及其編號、狀態、標籤、週期、模組、留言和附件一起匯入。',
  key: 'Plane 工作區和 API 金鑰',
  where: '在 Plane → Profile settings → Personal access tokens 中建立金鑰。金鑰只用於這次匯入，匯入結束後就會刪除。',
  workspace: 'Plane 工作區',
  apiKey: 'API 金鑰',
  next: '下一步',
  items: (n: number) => `${n} 個工作項目`,
}
