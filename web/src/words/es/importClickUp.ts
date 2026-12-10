import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Cada lista se convierte en un proyecto, con sus tareas, estados, etiquetas, subtareas, checklists y comentarios.',
  key: 'Token de API de ClickUp',
  where: 'Crea uno en ClickUp → Settings → Apps → API Token. Solo se usa para esta importación y se elimina cuando termina.',
  token: 'Token de API',
  findLists: 'Buscar listas',
  next: 'Siguiente',
  chooseAll: (name: string) => `Elegir todas las listas de ${name}`,
  tooMany: 'Elige cincuenta listas como máximo.',
  pace: 'Los planes más pequeños de ClickUp permiten unas 2000 tareas por hora.',
}
