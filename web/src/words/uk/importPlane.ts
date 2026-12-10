import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Кожен проєкт переноситься зі своїми робочими елементами та їхніми номерами, станами, мітками, циклами, модулями, коментарями й вкладеннями.',
  key: 'Робочий простір Plane і ключ API',
  where:
    'Створіть ключ у Plane → Profile settings → Personal access tokens. Він потрібен лише для цього імпорту й видаляється, коли той завершиться.',
  workspace: 'Робочий простір Plane',
  apiKey: 'Ключ API',
  next: 'Далі',
  items: (n: number) =>
    `${count(n)} ${plural(n, { one: 'робочий елемент', few: 'робочі елементи', many: 'робочих елементів', other: 'робочого елемента' })}`,
}
