import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Questa attività è stata eliminata o non hai accesso.',
  age: (n: number) => `${n} g`,
  created: (date: string) => `Creata ${date}`,
  updated: (date: string) => `Aggiornata ${date}`,
}
