import type * as en from '../runWindow.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

/* The agent's name stands after a colon or first, so it is never declined. */
export const RUN_WINDOW: Words<typeof en.RUN_WINDOW> = {
  open: (name: string) => `Відкрити запуск: ${name}`,
  title: (name: string) => `Запуск: ${name}`,
  close: 'Закрити',
  passedBy: (name: string) => `${name} переніс(-ла) завдання в його список`,
  unblockedBy: (name: string) => `${name} розблокував(-ла) завдання`,
  messageFrom: (name: string) => `Повідомлення, автор: ${name}`,
  startedAt: (when: string) => `Початок: ${when}`,
  took: (time: string) => `Тривалість: ${time}`,
  going: (time: string) => `Працює вже ${time}`,
  on: (machine: string) => `на ${machine}`,
  files: (n: number) =>
    `${count(n)} ${plural(n, { one: 'змінений файл', few: 'змінені файли', many: 'змінених файлів', other: 'зміненого файлу' })}`,
  commands: (n: number) => `${count(n)} ${plural(n, { one: 'команда', few: 'команди', many: 'команд', other: 'команди' })}`,
  showFiles: 'Показати змінені файли',
  showCommands: 'Показати виконані команди',
  model: 'Модель',
  tools: 'Інструменти',
  show: 'Показати',
  all: 'Усе',
  messages: 'Повідомлення',
  toolsFilter: 'Інструменти',
  filesFilter: 'Файли',
  commandsFilter: 'Команди',
  errors: 'Помилки',
  find: 'Знайти в цьому запуску',
  someOf: (n: number, of: number) => `${count(n)} з ${count(of)} ${plural(of, { one: 'кроку', other: 'кроків' })}`,
  noMatch: 'Немає відповідних кроків.',
  showAll: (n: number) => `Показати всі рядки (${count(n)})`,
  showLess: 'Показати менше',
}
