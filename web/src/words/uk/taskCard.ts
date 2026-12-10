import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Це завдання видалено або у вас немає до нього доступу.',
  age: (n: number) => `${n} д`,
  created: (date: string) => `Створено ${date}`,
  updated: (date: string) => `Оновлено ${date}`,
}
