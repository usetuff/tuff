import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Шаблоны',
  template: 'Шаблон',
  brief: 'Бриф',
  meeting: 'Заметки встречи',
  spec: 'Спецификация',
  report: 'Отчёт для клиента',
  inProject: (name: string) => `В проекте «${name}»`,
  saveAsTemplate: 'Сохранить как шаблон',
  savedAsTemplate: 'Сохранено как шаблон',
  noLongerTemplate: 'Больше не шаблон',
  couldNotSave: 'Не удалось сохранить как шаблон',
}
