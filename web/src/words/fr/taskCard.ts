import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Cette tâche a été supprimée, ou vous n’y avez pas accès.',
  age: (n: number) => `${n} j`,
  created: (date: string) => `Créée le ${date}`,
  updated: (date: string) => `Modifiée le ${date}`,
  completed: (title: string) => `Tâche terminée : ${title}`,
  completeAsk: (title: string) => `Terminer « ${title} » ?`,
  completeParts: (n: number) =>
    one(n) ? `${n} sous-tâche ouverte sera aussi terminée.` : `${n} sous-tâches ouvertes seront aussi terminées.`,
  complete: 'Terminer',
}
