import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Шаблони',
  template: 'Шаблон',
  brief: 'Бриф',
  meeting: 'Нотатки зустрічі',
  spec: 'Специфікація',
  report: 'Звіт для клієнта',
  inProject: (name: string) => `Проєкт «${name}»`,
  saveAsTemplate: 'Зберегти як шаблон',
  savedAsTemplate: 'Збережено як шаблон',
  noLongerTemplate: 'Більше не шаблон',
  couldNotSave: 'Не вдалося зберегти як шаблон',
}
