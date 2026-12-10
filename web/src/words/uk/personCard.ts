import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

/* Counted tasks (завдання) are neuter. */
const open = (n: number) => `${count(n)} ${plural(n, { one: 'відкрите', few: 'відкриті', many: 'відкритих', other: 'відкритого' })}`

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `Профіль: ${name}`,
  openTheirPage: 'Відкрити сторінку в розділі «Люди та агенти»',
  couldNotLoad: 'Не вдалося завантажити цей профіль.',
  removed: 'Більше не в цьому робочому просторі',
  removedSays: 'Повідомлення та завдання залишаються там, де були. Увійти в цей робочий простір більше не вийде.',
  localTime: (clock: string) => `${clock} за місцевим часом`,
  message: 'Написати',
  projectsYouShare: 'Спільні проєкти',
  nOpen: (n: number) => open(n),
  nOverdue: (n: number) =>
    `${count(n)} ${plural(n, { one: 'прострочене', few: 'прострочені', many: 'прострочених', other: 'простроченого' })}`,
  nDone: (n: number) => `${count(n)} ${plural(n, { one: 'виконане', few: 'виконані', many: 'виконаних', other: 'виконаного' })} за 30 днів`,
  assignedTo: (self: boolean, name: string, n: number) => `${self ? 'Призначено вам' : `Призначено: ${name}`} · ${open(n)}`,
}
