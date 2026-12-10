import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Ձևանմուշներ',
  template: 'Ձևանմուշ',
  brief: 'Բրիֆ',
  meeting: 'Հանդիպման նշումներ',
  spec: 'Տեխնիկական առաջադրանք',
  report: 'Հաշվետվություն հաճախորդի համար',
  inProject: (name: string) => `Նախագիծ՝ ${name}`,
  saveAsTemplate: 'Պահել որպես ձևանմուշ',
  savedAsTemplate: 'Պահված է որպես ձևանմուշ',
  noLongerTemplate: 'Այլևս ձևանմուշ չէ',
  couldNotSave: 'Չհաջողվեց պահել որպես ձևանմուշ',
}
