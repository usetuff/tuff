import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `О человеке: ${name}`,
  openTheirPage: 'Открыть страницу в разделе «Люди и агенты»',
  couldNotLoad: 'Не удалось загрузить профиль.',
  removed: 'Больше не в этом рабочем пространстве',
  removedSays: 'Сообщения и задачи остаются на месте. Войти в это рабочее пространство больше нельзя.',
  localTime: (clock: string) => `${clock} по местному времени`,
  message: 'Написать',
  projectsYouShare: 'Общие проекты',
  nOpen: (n: number) => `Открыто: ${count(n)}`,
  nOverdue: (n: number) => `Просрочено: ${count(n)}`,
  nDone: (n: number) => `Выполнено за 30 дней: ${count(n)}`,
  assignedTo: (self: boolean, name: string, n: number) => `Исполнитель: ${self ? 'вы' : name} · открыто: ${count(n)}`,
}
