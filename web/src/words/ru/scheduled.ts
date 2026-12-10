import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Запланировать сообщение',
  later: 'Отправить позже',
  tomorrowAt: (time: string) => `Завтра в ${time}`,
  mondayAt: (time: string) => `В понедельник в ${time}`,
  custom: 'Другое время',
  set: 'Запланировать',
  heading: 'Запланированные',
  sends: (when: string) => `Отправка: ${when}`,
  sendNow: 'Отправить сейчас',
  edit: 'Изменить',
  reschedule: 'Изменить время',
  remove: 'Удалить',
  seeAll: (n: number) => `Показать все (${count(n)})`,
  notSent: 'Не отправлено',
  roomLost: 'Вы не можете отправлять сообщения в этот чат.',
  threadLost: 'Сообщение, на которое оно отвечает, удалено.',
  failed: 'Не удалось отправить.',
  goneRoom: 'Чат, в котором вас больше нет',
  inThread: 'Ответ в ветке',
  past: 'Это время уже прошло.',
  couldNot: 'Не удалось запланировать сообщение. Попробуйте ещё раз.',
  couldNotSend: 'Не удалось отправить сообщение. Попробуйте ещё раз.',
}
