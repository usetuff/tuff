import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Назад',
  next: 'Далее',
  markUp: 'Рисовать',
  arrow: 'Стрелка',
  box: 'Рамка',
  pen: 'Перо',
  addToReply: 'Добавить в ответ',
  markFailed: 'Не удалось подготовить картинку. Попробуйте ещё раз.',
  gone: (name: string) => `${name} — больше недоступен`,
  privatePicture: 'Изображение недоступно',
  offline: (name: string) => `${name} — недоступен без подключения`,
  downloadName: (name: string) => `Скачать: ${name}`,
  download: 'Скачать',
  file: 'Файл',
  couldNotShow: 'Не удалось показать.',
  attachments: (n: number) => `${count(n)} ${plural(n, { one: 'вложение', few: 'вложения', many: 'вложений', other: 'вложения' })}`,
  downloadAll: 'Скачать все',
  open: 'Открыть',
}
