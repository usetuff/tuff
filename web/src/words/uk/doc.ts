import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Попереднє',
  next: 'Наступне',
  markUp: 'Малювати',
  arrow: 'Стрілка',
  box: 'Рамка',
  pen: 'Перо',
  addToReply: 'Додати до відповіді',
  markFailed: 'Не вдалося підготувати зображення. Спробуйте ще раз.',
  gone: (name: string) => `${name} — більше недоступно`,
  privatePicture: 'Зображення недоступне',
  offline: (name: string) => `${name} — недоступно офлайн`,
  downloadName: (name: string) => `Скачати ${name}`,
  download: 'Скачати',
  file: 'Файл',
  couldNotShow: 'Не вдалося показати.',
  attachments: (n: number) => `${count(n)} ${plural(n, { one: 'вкладення', few: 'вкладення', many: 'вкладень', other: 'вкладення' })}`,
  downloadAll: 'Скачати все',
  open: 'Відкрити',
}
