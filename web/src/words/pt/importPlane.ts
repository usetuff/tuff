import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Cada projeto vem com seus itens de trabalho e respectivos números, estados, etiquetas, ciclos, módulos, comentários e anexos.',
  key: 'Espaço de trabalho do Plane e chave de API',
  where:
    'Crie uma chave no Plane → Profile settings → Personal access tokens. Ela é usada só nesta importação e excluída quando ela termina.',
  workspace: 'Espaço de trabalho do Plane',
  apiKey: 'Chave de API',
  next: 'Avançar',
  items: (n: number) => `${n} ${one(n) ? 'item de trabalho' : 'itens de trabalho'}`,
}
