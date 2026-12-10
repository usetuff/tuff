import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Файл слишком большой для просмотра. Скачайте его, чтобы открыть.',
  failed: 'Этот файл нельзя просмотреть. Скачайте его, чтобы открыть.',
  firstRows: (shown: number, total: number | null) =>
    total === null
      ? `Первые строки: ${count(shown)}`
      : `Первые ${count(shown)} из ${count(total)} ${plural(total, { one: 'строки', few: 'строк', many: 'строк', other: 'строк' })}`,
  firstColumns: (shown: number, total: number) =>
    `первые ${count(shown)} из ${count(total)} ${plural(total, { one: 'столбца', few: 'столбцов', many: 'столбцов', other: 'столбцов' })}`,
  rows: (total: number) => `${count(total)} ${plural(total, { one: 'строка', few: 'строки', many: 'строк', other: 'строки' })}`,
  emptySheet: 'Этот лист пуст.',
  sheets: 'Листы',
  picturesLeftOut: 'Некоторые изображения здесь не показаны. Скачайте файл, чтобы их увидеть.',
  emptyFile: 'Этот файл пуст.',
}
