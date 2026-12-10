import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Каждый проект переносится с рабочими элементами и их номерами, состояниями, метками, циклами, модулями, комментариями и вложениями.',
  key: 'Рабочее пространство Plane и API-ключ',
  where:
    'Создайте ключ в Plane → Profile settings → Personal access tokens. Он нужен только для этого импорта и удаляется, когда импорт закончится.',
  workspace: 'Рабочее пространство Plane',
  apiKey: 'API-ключ',
  next: 'Далее',
  items: (n: number) =>
    `${count(n)} ${plural(n, { one: 'рабочий элемент', few: 'рабочих элемента', many: 'рабочих элементов', other: 'рабочего элемента' })}`,
}
