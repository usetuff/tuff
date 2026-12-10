import type * as en from '../runWindow.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const RUN_WINDOW: Words<typeof en.RUN_WINDOW> = {
  open: (name: string) => `Открыть запуск: ${name}`,
  title: (name: string) => `Запуск: ${name}`,
  close: 'Закрыть',
  passedBy: (name: string) => `Перемещена в список агента · ${name}`,
  unblockedBy: (name: string) => `Разблокирована · ${name}`,
  messageFrom: (name: string) => `Сообщение · ${name}`,
  startedAt: (when: string) => `Начат ${when}`,
  took: (time: string) => `Длился ${time}`,
  going: (time: string) => `Работает ${time}`,
  on: (machine: string) => `на ${machine}`,
  files: (n: number) =>
    plural(n, {
      one: `Изменён ${count(n)} файл`,
      few: `Изменено ${count(n)} файла`,
      many: `Изменено ${count(n)} файлов`,
      other: `Изменено ${count(n)} файла`,
    }),
  commands: (n: number) => `${count(n)} ${plural(n, { one: 'команда', few: 'команды', many: 'команд', other: 'команды' })}`,
  showFiles: 'Показать изменённые файлы',
  showCommands: 'Показать выполненные команды',
  model: 'Модель',
  tools: 'Инструменты',
  show: 'Показать',
  all: 'Все',
  messages: 'Сообщения',
  toolsFilter: 'Инструменты',
  filesFilter: 'Файлы',
  commandsFilter: 'Команды',
  errors: 'Ошибки',
  find: 'Найти в этом запуске',
  someOf: (n: number, of: number) =>
    `${count(n)} из ${count(of)} ${plural(of, { one: 'шага', few: 'шагов', many: 'шагов', other: 'шагов' })}`,
  noMatch: 'Подходящих шагов нет.',
  showAll: (n: number) => `Показать все ${count(n)} ${plural(n, { one: 'строку', few: 'строки', many: 'строк', other: 'строки' })}`,
  showLess: 'Свернуть',
}
