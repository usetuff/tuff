import type * as en from '../importFrom.js'
import type { Words } from '../../data/words.js'
import { andList, count, plural } from './grammar.js'

/* What was left behind is said as "what: how many", so a count never has to
   agree with a clause after it. */
const tasks = (n: number) => `${count(n)} ${plural(n, { one: 'завдання', few: 'завдання', many: 'завдань', other: 'завдання' })}`
const files = (n: number) => `${count(n)} ${plural(n, { one: 'файл', few: 'файли', many: 'файлів', other: 'файлу' })}`

export const IMPORT_FROM: Words<typeof en.IMPORT_FROM> = {
  head: 'Імпорт',
  linearHint: 'Кожна команда стає проєктом зі своїми тікетами, номерами, статусами, мітками, спринтами й коментарями.',
  jiraHint:
    'Кожен проєкт переноситься зі своїми тікетами та їхніми номерами, статусами, епіками, підзавданнями, спринтами, коментарями й вкладеннями.',
  asanaHint: 'Кожен проєкт переноситься зі своїми розділами, завданнями, підзавданнями, тегами, коментарями й вкладеннями.',
  linearKey: 'Ключ API Linear',
  linearWhere:
    'Створіть його в Linear → Settings → Security & access. Він потрібен лише для цього імпорту й видаляється, коли той завершиться.',
  jiraKey: 'Сайт Jira, електронна пошта й API-токен',
  jiraWhere:
    'Створіть токен на id.atlassian.com → Security → API tokens. Він потрібен лише для цього імпорту й видаляється, коли той завершиться.',
  jiraSite: 'Сайт Jira',
  jiraEmail: 'Електронна пошта',
  jiraToken: 'API-токен',
  asanaKey: 'Персональний токен доступу Asana',
  asanaWhere:
    'Створіть його в Asana → My settings → Apps → Developer apps. Він потрібен лише для цього імпорту й видаляється, коли той завершиться.',
  makeKey: 'Створити ключ',
  makeToken: 'Створити токен',
  howToKey: 'Як створити ключ',
  findTeams: 'Знайти команди',
  findProjects: 'Знайти проєкти',
  issues: (n: number) => `${count(n)} ${plural(n, { one: 'тікет', few: 'тікети', many: 'тікетів', other: 'тікета' })}`,
  tasks: (n: number) => tasks(n),
  start: 'Імпортувати',
  running: 'Імпорт…',
  brought: (n: number) => `Перенесено: ${count(n)}`,
  done: 'Готово',
  failed: 'Зупинено',
  stop: 'Зупинити імпорт',
  source: 'Імпорт з',
  attachments: 'Переносити вкладення',
  attachmentsHint: 'Без них швидше. Файли буде лише названо.',
  goOn: 'Продовжити',
  goOnHint: 'Введіть ключ ще раз, щоб продовжити з місця зупинки.',
  paused: 'Призупинено — виберіть той самий файл, щоб продовжити.',
  whosWho: 'Хто є хто',
  whosWhoHint: 'Виберіть, хто кожна людина тут. Її завдання буде призначено їй. До робочого простору нікого не додають.',
  nobody: 'Ніхто — залишити ім’я',
  whoIs: (name: string) => `Хто тут ${name}`,
  broughtAll: (parts: string[]) => `Перенесено: ${andList(parts)}.`,
  nTasks: (n: number) => tasks(n),
  nComments: (n: number) => `${count(n)} ${plural(n, { one: 'коментар', few: 'коментарі', many: 'коментарів', other: 'коментаря' })}`,
  nFiles: (n: number) => files(n),
  nDocuments: (n: number) => `${count(n)} ${plural(n, { one: 'документ', few: 'документи', many: 'документів', other: 'документа' })}`,
  nFolders: (n: number) => `${count(n)} ${plural(n, { one: 'папка', few: 'папки', many: 'папок', other: 'папки' })}`,
  leftBehind: 'Не перенесено:',
  filesBig: (n: number) => `${files(n)} понад 10 МБ`,
  filesWithheld: (n: number, from: string) => `файли, яких не надав ${from}: ${count(n)}`,
  filesNamed: (n: number) => `файли, лише названі, але не перенесені: ${count(n)}`,
  commentsCapped: (n: number) => `коментарі понад те, що вміщує завдання: ${count(n)}`,
  commentsOlder: (from: string) => `старіші коментарі, яких немає в експорті з ${from}`,
  flattened: (n: number) => `сторінки, глибші за чотири папки, — у четвертій: ${count(n)}`,
  named: (n: number) => `завдання, де людей збережено як імена: ${count(n)}`,
  numbersTaken: (numbers: string) => `завдання, чиї номери вже мало інше завдання тут (${numbers})`,
  partsLeft: (n: number) => `підзавдання, чиє завдання не перенеслося: ${count(n)}`,
  itemsPartial: (n: number, from: string) => `завдання, коментарів чи файлів яких не надав ${from}: ${count(n)}`,
  someoneElses: 'Розпочато кимось іншим',
  goOnFile: 'Виберіть той самий файл, щоб продовжити.',
  several: (from: string) => `Над одним завданням можуть працювати кілька людей, як у ${from}.`,
}
