import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Şablonlar',
  template: 'Şablon',
  brief: 'Brif',
  meeting: 'Toplantı notları',
  spec: 'Şartname',
  report: 'Müşteri raporu',
  inProject: (name: string) => `${name} projesinde`,
  saveAsTemplate: 'Şablon olarak kaydet',
  savedAsTemplate: 'Şablon olarak kaydedildi',
  noLongerTemplate: 'Artık şablon değil',
  couldNotSave: 'Şablon olarak kaydedilemedi',
}
