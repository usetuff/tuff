import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Plantillas',
  template: 'Plantilla',
  brief: 'Brief',
  meeting: 'Notas de reunión',
  spec: 'Especificación',
  report: 'Informe para el cliente',
  inProject: (name: string) => `En ${name}`,
  saveAsTemplate: 'Guardar como plantilla',
  savedAsTemplate: 'Guardado como plantilla',
  noLongerTemplate: 'Ya no es una plantilla',
  couldNotSave: 'No se pudo guardar como plantilla',
}
