import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Проєктів поки немає.',
  whatAProjectIs: 'Проєкт тримає завдання, чат, документи й оголошення в одному місці.',
  archive: 'Архів',
  more: 'Більше',
  moveToBin: 'Перемістити в кошик',
  unarchive: 'Повернути з архіву',
  restore: 'Відновити',
  deletePermanently: 'Видалити назавжди',
  pressAgain: 'Натисніть ще раз',
  archivedOn: (day: string) => `архівовано ${day}`,
  deletedOn: (day: string, left: string) => `видалено ${day} · ${left}`,
  lessThanADay: 'залишилося менше доби',
  daysLeft: (n: number) =>
    `${plural(n, { one: 'залишився', few: 'залишилося', many: 'залишилося', other: 'залишилося' })} ${count(n)} ${plural(n, { one: 'день', few: 'дні', many: 'днів', other: 'дня' })}`,
}
