import type * as en from '../new.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const NEW: Words<typeof en.NEW> = {
  projectName: 'Назва проєкту',
  waitingForUpload: 'Чекаємо, доки завантаження завершиться…',
  toCreate: '⌘↵, щоб створити',
  /* Stands after a colon in the pickers' names: "Виконавець: нове завдання". */
  theNewTask: 'нове завдання',
  taskTitle: 'Назва завдання',
  noList: 'Без списку',
  noOne: 'Ніхто',
  labels: (n: number) => `${count(n)} ${plural(n, { one: 'мітка', few: 'мітки', many: 'міток', other: 'мітки' })}`,
  dueOfNewTask: 'Термін нового завдання',
  startOfNewTask: 'Початок нового завдання',
  postTitle: 'Заголовок оголошення',
  writePost: 'Напишіть оголошення…',
  post: 'Опублікувати',
  saveDraft: 'Зберегти чернетку',
  toPost: '⌘↵, щоб опублікувати',
  createMore: 'Створити ще',
  taskCreated: 'Завдання створено',
  openIt: 'Відкрити',
  startFrom: 'Почати з шаблону',
  noTemplates: 'Шаблонів поки немає',
  noTemplatesHint: 'Збережіть завдання як шаблон через його меню ⋯.',
  templateOptions: (name: string) => `Параметри шаблону «${name}»`,
  templateName: 'Назва шаблону',
  rename: 'Перейменувати',
  deleteTemplate: 'Видалити шаблон',
  addsSubtasks: (n: number) =>
    `Додає ${count(n)} ${plural(n, { one: 'підзавдання', few: 'підзавдання', many: 'підзавдань', other: 'підзавдання' })}`,
}
