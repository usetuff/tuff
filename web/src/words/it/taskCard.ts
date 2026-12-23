import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Questa attività è stata eliminata o non hai accesso.',
  age: (n: number) => `${n} g`,
  created: (date: string) => `Creata ${date}`,
  updated: (date: string) => `Aggiornata ${date}`,
  completed: (title: string) => `Completata: ${title}`,
  completeAsk: (title: string) => `Completare “${title}”?`,
  completeParts: (n: number) =>
    one(n) ? `Verrà completata anche ${n} sottoattività aperta.` : `Verranno completate anche ${n} sottoattività aperte.`,
  complete: 'Completa',
}
