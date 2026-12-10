import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Cada proyecto llega con sus elementos de trabajo y sus números, estados, etiquetas, ciclos, módulos, comentarios y adjuntos.',
  key: 'Espacio de trabajo de Plane y clave de API',
  where:
    'Crea una clave en Plane → Profile settings → Personal access tokens. Solo se usa para esta importación y se elimina cuando termina.',
  workspace: 'Espacio de trabajo de Plane',
  apiKey: 'Clave de API',
  next: 'Siguiente',
  items: (n: number) => `${n} ${one(n) ? 'elemento de trabajo' : 'elementos de trabajo'}`,
}
