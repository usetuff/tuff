import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Експорт дошки Trello',
  where: 'У Trello відкрийте меню дошки → Поділитися → Експортувати як JSON, а потім виберіть файл тут. Він читається в цьому браузері.',
  choose: 'Вибрати файл',
  reading: 'Читання…',
  notBoard: 'Це не експорт дошки Trello.',
  tooBig: 'Цей файл більший за 200 МБ.',
  tooMany: 'На цій дошці понад 20 000 карток.',
  board: (cards: number, comments: number) =>
    `${count(cards)} ${plural(cards, { one: 'картка', few: 'картки', many: 'карток', other: 'картки' })}, ${count(comments)} ${plural(comments, { one: 'коментар', few: 'коментарі', many: 'коментарів', other: 'коментаря' })}`,
  archived: 'Перенести архівні картки',
  archivedHint: (n: number) => `Архівні картки (${count(n)}) потраплять до списку Archived.`,
  loses: 'Завантажені файли буде названо з посиланням на картку. Коментарі, старші за останні 1000 дій у Trello, залишаться в Trello.',
  hint: 'Дошка стає проєктом зі своїми списками, картками та їхніми номерами, мітками, датами, чеклистами й коментарями.',
  sending: (n: number, of: number) => `Імпорт… ${count(n)} з ${count(of)}`,
  keepOpen: 'Не закривайте цю сторінку, доки імпорт не завершиться.',
}
