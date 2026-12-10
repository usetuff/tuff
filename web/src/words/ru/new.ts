import type * as en from '../new.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const NEW: Words<typeof en.NEW> = {
  projectName: 'Название проекта',
  waitingForUpload: 'Ждём окончания загрузки…',
  toCreate: '⌘↵ — создать',
  theNewTask: 'новая задача',
  taskTitle: 'Название задачи',
  noList: 'Без списка',
  noOne: 'Никто',
  labels: (n: number) => `${count(n)} ${plural(n, { one: 'метка', few: 'метки', many: 'меток', other: 'метки' })}`,
  dueOfNewTask: 'Срок новой задачи',
  startOfNewTask: 'Дата начала новой задачи',
  postTitle: 'Заголовок объявления',
  writePost: 'Напишите объявление…',
  post: 'Опубликовать',
  saveDraft: 'Сохранить черновик',
  toPost: '⌘↵ — опубликовать',
  createMore: 'Создать ещё',
  taskCreated: 'Задача создана',
  openIt: 'Открыть',
  startFrom: 'Начать с шаблона',
  noTemplates: 'Шаблонов пока нет',
  noTemplatesHint: 'Сохраните задачу как шаблон в её меню ⋯.',
  templateOptions: (name: string) => `Параметры шаблона «${name}»`,
  templateName: 'Название шаблона',
  rename: 'Переименовать',
  deleteTemplate: 'Удалить шаблон',
  addsSubtasks: (n: number) =>
    `Добавит ${count(n)} ${plural(n, { one: 'подзадачу', few: 'подзадачи', many: 'подзадач', other: 'подзадачи' })}`,
}
