import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Cette tâche a été supprimée, ou vous n’y avez pas accès.',
  age: (n: number) => `${n} j`,
  created: (date: string) => `Créée le ${date}`,
  updated: (date: string) => `Modifiée le ${date}`,
}
