import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Особисті',
  chat: 'Чати',
  moreProjects: (n: number) => `Ще ${count(n)} ${plural(n, { one: 'проєкт', few: 'проєкти', many: 'проєктів', other: 'проєкту' })}`,
  moreChats: (n: number) => `Ще ${count(n)} ${plural(n, { one: 'чат', few: 'чати', many: 'чатів', other: 'чату' })}`,
  showInList: 'Показати в списку',
  hide: 'Сховати',
  hidden: 'Приховані',
  leaveChannel: 'Вийти з каналу',
  leaveName: (room: string) => `Вийти з #${room}?`,
  leaveChosen: (room: string) => `Ви більше не бачитимете #${room}. Хтось із каналу може додати вас знову.`,
  leaveOpen: (room: string) =>
    `#${room} залишається відкритим для всіх у проєкті. Він переміститься в інші чати, і ви отримуватимете сповіщення, лише коли вас згадають.`,
  leave: 'Вийти',
  leaving: 'Вихід…',
  cancel: 'Скасувати',
  couldntLeave: 'Не вдалося вийти. Спробуйте ще раз.',
  showLess: 'Показати менше',
}
