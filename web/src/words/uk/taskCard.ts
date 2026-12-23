import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Це завдання видалено або у вас немає до нього доступу.',
  age: (n: number) => `${n} д`,
  created: (date: string) => `Створено ${date}`,
  updated: (date: string) => `Оновлено ${date}`,
  completed: (title: string) => `Виконано: ${title}`,
  completeAsk: (title: string) => `Виконати «${title}»?`,
  completeParts: (n: number) =>
    `Разом із ним буде виконано ${count(n)} ${plural(n, { one: 'відкрите підзавдання', few: 'відкриті підзавдання', many: 'відкритих підзавдань', other: 'відкритого підзавдання' })}.`,
  complete: 'Виконати',
}
