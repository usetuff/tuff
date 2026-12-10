import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Modelos',
  template: 'Modelo',
  brief: 'Briefing',
  meeting: 'Ata de reunião',
  spec: 'Especificação',
  report: 'Relatório para o cliente',
  inProject: (name: string) => `Em ${name}`,
  saveAsTemplate: 'Salvar como modelo',
  savedAsTemplate: 'Salvo como modelo',
  noLongerTemplate: 'Não é mais um modelo',
  couldNotSave: 'Não foi possível salvar como modelo',
}
