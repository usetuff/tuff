import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: '範本',
  template: '範本',
  brief: '簡報',
  meeting: '會議記錄',
  spec: '規格',
  report: '客戶報告',
  inProject: (name: string) => `在 ${name} 中`,
  saveAsTemplate: '儲存為範本',
  savedAsTemplate: '已儲存為範本',
  noLongerTemplate: '已不再是範本',
  couldNotSave: '無法儲存為範本',
}
