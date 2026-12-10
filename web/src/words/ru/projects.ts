import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Проектов пока нет.',
  whatAProjectIs: 'В проекте задачи, чат, документы и объявления собраны в одном месте.',
  archive: 'Архив',
  more: 'Ещё',
  moveToBin: 'В корзину',
  unarchive: 'Вернуть из архива',
  restore: 'Восстановить',
  deletePermanently: 'Удалить навсегда',
  pressAgain: 'Нажмите ещё раз',
  archivedOn: (day: string) => `в архиве с ${day}`,
  deletedOn: (day: string, left: string) => `удалён ${day} · ${left}`,
  lessThanADay: 'осталось меньше дня',
  daysLeft: (n: number) =>
    plural(n, {
      one: `остался ${count(n)} день`,
      few: `осталось ${count(n)} дня`,
      many: `осталось ${count(n)} дней`,
      other: `осталось ${count(n)} дня`,
    }),
}
