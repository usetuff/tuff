import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Cada lista vira um projeto, com suas tarefas, status, tags, subtarefas, checklists e comentários.',
  key: 'Token de API do ClickUp',
  where: 'Crie um no ClickUp → Settings → Apps → API Token. Ele é usado só nesta importação e excluído quando ela termina.',
  token: 'Token de API',
  findLists: 'Encontrar listas',
  next: 'Avançar',
  chooseAll: (name: string) => `Escolher todas as listas de ${name}`,
  tooMany: 'Escolha no máximo cinquenta listas.',
  pace: 'Os planos menores do ClickUp permitem cerca de 2.000 tarefas por hora.',
}
