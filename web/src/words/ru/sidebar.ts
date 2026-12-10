import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Личные',
  chat: 'Чаты',
  moreProjects: (n: number) => `Ещё ${count(n)} ${plural(n, { one: 'проект', few: 'проекта', many: 'проектов', other: 'проекта' })}`,
  moreChats: (n: number) => `Ещё ${count(n)} ${plural(n, { one: 'чат', few: 'чата', many: 'чатов', other: 'чата' })}`,
  showInList: 'Показывать в списке',
  hide: 'Скрыть',
  hidden: 'Скрытые',
  leaveChannel: 'Выйти из канала',
  leaveName: (room: string) => `Выйти из #${room}?`,
  leaveChosen: (room: string) => `Вы перестанете видеть #${room}. Вернуть вас может любой участник канала.`,
  leaveOpen: (room: string) =>
    `#${room} останется открытым для всех в проекте. Он переместится под «Ещё» в списке чатов, а уведомления будут приходить, только когда вас упомянут.`,
  leave: 'Выйти',
  leaving: 'Выход…',
  cancel: 'Отмена',
  couldntLeave: 'Не удалось выйти. Попробуйте ещё раз.',
  showLess: 'Свернуть',
}
