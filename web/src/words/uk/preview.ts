import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

/* "з 1 000 рядків": the total after з is genitive. */
export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Завеликий для попереднього перегляду. Скачайте, щоб відкрити.',
  failed: 'Для цього файлу немає попереднього перегляду. Скачайте, щоб відкрити.',
  firstRows: (shown: number, total: number | null) =>
    total === null
      ? `Перші рядки: ${count(shown)}`
      : `Перші ${count(shown)} з ${count(total)} ${plural(total, { one: 'рядка', other: 'рядків' })}`,
  firstColumns: (shown: number, total: number) =>
    `перші ${count(shown)} з ${count(total)} ${plural(total, { one: 'стовпця', other: 'стовпців' })}`,
  rows: (total: number) => `${count(total)} ${plural(total, { one: 'рядок', few: 'рядки', many: 'рядків', other: 'рядка' })}`,
  emptySheet: 'Цей аркуш порожній.',
  sheets: 'Аркуші',
  picturesLeftOut: 'Деякі зображення тут не показано. Скачайте файл, щоб їх побачити.',
  emptyFile: 'Цей файл порожній.',
}
