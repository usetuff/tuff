import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Пошук емодзі',
  recent: 'Нещодавні',
  people: 'Смайлики та люди',
  nature: 'Тварини та природа',
  food: 'Їжа та напої',
  activities: 'Дозвілля',
  travel: 'Подорожі та місця',
  objects: 'Об’єкти',
  symbols: 'Символи',
  flags: 'Прапори',
  skinTone: 'Колір шкіри',
  tones: ['Стандартний', 'Світлий', 'Середньо-світлий', 'Середній', 'Середньо-темний', 'Темний'],
  noneFound: (q: string) => `Немає емодзі за запитом «${q}»`,
  pickOne: 'Виберіть емодзі',
}
