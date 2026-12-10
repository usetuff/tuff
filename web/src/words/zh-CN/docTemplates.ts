import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: '模板',
  template: '模板',
  brief: '简报',
  meeting: '会议记录',
  spec: '需求说明',
  report: '客户报告',
  inProject: (name: string) => `在 ${name} 中`,
  saveAsTemplate: '存为模板',
  savedAsTemplate: '已存为模板',
  noLongerTemplate: '已不再是模板',
  couldNotSave: '无法存为模板',
}
