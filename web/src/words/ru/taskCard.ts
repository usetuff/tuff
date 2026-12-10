import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Эта задача удалена, или у вас нет к ней доступа.',
  age: (n: number) => `${n} д`,
  created: (date: string) => `Создана ${date}`,
  updated: (date: string) => `Изменена ${date}`,
}
