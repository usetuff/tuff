import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Chaque projet arrive avec ses éléments de travail et leurs numéros, états, étiquettes, cycles, modules, commentaires et pièces jointes.',
  key: 'Espace de travail Plane et clé d’API',
  where:
    'Créez une clé dans Plane → Profile settings → Personal access tokens. Elle ne sert qu’à cette importation et est supprimée à la fin.',
  workspace: 'Espace de travail Plane',
  apiKey: 'Clé d’API',
  next: 'Suivant',
  items: (n: number) => `${n} ${one(n) ? 'élément de travail' : 'éléments de travail'}`,
}
