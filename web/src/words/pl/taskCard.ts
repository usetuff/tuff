import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'To zadanie zostało usunięte lub nie masz do niego dostępu.',
  age: (n: number) => `${n} d.`,
  created: (date: string) => `Utworzono ${date}`,
  updated: (date: string) => `Zaktualizowano ${date}`,
  completed: (title: string) => `Ukończono: ${title}`,
  completeAsk: (title: string) => `Ukończyć „${title}”?`,
  completeParts: (n: number) =>
    `Razem z nim ${plural(n, { one: 'zostanie ukończone', few: 'zostaną ukończone', many: 'zostanie ukończonych', other: 'zostanie ukończone' })} ${count(n)} ${plural(n, { one: 'otwarte podzadanie', few: 'otwarte podzadania', many: 'otwartych podzadań', other: 'otwartego podzadania' })}.`,
  complete: 'Ukończ',
}
