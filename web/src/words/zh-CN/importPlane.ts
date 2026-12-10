import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: '每个项目都会连同它的工作项及编号、状态、标签、周期、模块、评论和附件一起导入。',
  key: 'Plane 工作区和 API 密钥',
  where: '在 Plane → Profile settings → Personal access tokens 中创建密钥。它只用于这次导入，导入完成后即删除。',
  workspace: 'Plane 工作区',
  apiKey: 'API 密钥',
  next: '下一步',
  items: (n: number) => `${n} 个工作项`,
}
