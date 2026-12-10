import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: '템플릿',
  template: '템플릿',
  brief: '브리프',
  meeting: '회의록',
  spec: '사양서',
  report: '클라이언트 보고서',
  inProject: (name: string) => `${name}에 있음`,
  saveAsTemplate: '템플릿으로 저장',
  savedAsTemplate: '템플릿으로 저장했어요',
  noLongerTemplate: '더 이상 템플릿이 아니에요',
  couldNotSave: '템플릿으로 저장하지 못했어요',
}
