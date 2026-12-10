import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Экспорт доски Trello',
  where: 'В Trello откройте меню доски → «Поделиться» → «Экспорт в JSON» и выберите здесь файл. Он читается в этом браузере.',
  choose: 'Выбрать файл',
  reading: 'Чтение…',
  notBoard: 'Это не экспорт доски Trello.',
  tooBig: 'Файл больше 200 МБ.',
  tooMany: 'На этой доске больше 20 000 карточек.',
  board: (cards: number, comments: number) =>
    `${count(cards)} ${plural(cards, { one: 'карточка', few: 'карточки', many: 'карточек', other: 'карточки' })}, ${count(comments)} ${plural(comments, { one: 'комментарий', few: 'комментария', many: 'комментариев', other: 'комментария' })}`,
  archived: 'Перенести архивные карточки',
  archivedHint: (n: number) => `Архивные карточки (${count(n)}) попадут в список Archived.`,
  loses: 'Загруженные файлы будут названы со ссылкой на карточку. Комментарии старше последних 1000 действий в Trello останутся в Trello.',
  hint: 'Доска становится проектом — со списками, карточками и их номерами, метками, датами, чек-листами и комментариями.',
  sending: (n: number, of: number) => `Импорт… ${count(n)} из ${count(of)}`,
  keepOpen: 'Не закрывайте эту страницу, пока импорт не закончится.',
}
