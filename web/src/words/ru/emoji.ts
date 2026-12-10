import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Поиск эмодзи',
  recent: 'Недавние',
  people: 'Смайлики и люди',
  nature: 'Животные и природа',
  food: 'Еда и напитки',
  activities: 'Занятия',
  travel: 'Путешествия и места',
  objects: 'Предметы',
  symbols: 'Символы',
  flags: 'Флаги',
  skinTone: 'Тон кожи',
  tones: ['По умолчанию', 'Светлый', 'Умеренно светлый', 'Средний', 'Умеренно тёмный', 'Тёмный'],
  noneFound: (q: string) => `Нет эмодзи по запросу «${q}»`,
  pickOne: 'Выберите эмодзи',
}
