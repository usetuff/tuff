import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Modèles',
  template: 'Modèle',
  brief: 'Brief',
  meeting: 'Compte rendu',
  spec: 'Spécification',
  report: 'Rapport client',
  inProject: (name: string) => `Dans ${name}`,
  saveAsTemplate: 'Enregistrer comme modèle',
  savedAsTemplate: 'Enregistré comme modèle',
  noLongerTemplate: 'Ne sert plus de modèle',
  couldNotSave: 'Impossible de l’enregistrer comme modèle',
}
