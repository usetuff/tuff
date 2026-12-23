import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Эта задача удалена, или у вас нет к ней доступа.',
  age: (n: number) => `${n} д`,
  created: (date: string) => `Создана ${date}`,
  updated: (date: string) => `Изменена ${date}`,
  completed: (title: string) => `Задача выполнена: ${title}`,
  completeAsk: (title: string) => `Выполнить задачу «${title}»?`,
  completeParts: (n: number) =>
    `Вместе с ней ${plural(n, { one: 'будет выполнена', few: 'будут выполнены', many: 'будут выполнены', other: 'будут выполнены' })} ${count(n)} ${plural(n, { one: 'открытая подзадача', few: 'открытые подзадачи', many: 'открытых подзадач', other: 'открытой подзадачи' })}.`,
  complete: 'Выполнить',
}
