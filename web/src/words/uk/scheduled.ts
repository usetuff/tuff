import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Запланувати повідомлення',
  later: 'Запланувати на потім',
  tomorrowAt: (time: string) => `Завтра о ${time}`,
  mondayAt: (time: string) => `У понеділок о ${time}`,
  custom: 'Інший час',
  set: 'Запланувати',
  heading: 'Заплановані',
  sends: (when: string) => `Надсилання: ${when}`,
  sendNow: 'Надіслати зараз',
  edit: 'Редагувати',
  reschedule: 'Змінити час',
  remove: 'Видалити',
  seeAll: (n: number) => `Переглянути всі (${n})`,
  notSent: 'Не надіслано',
  roomLost: 'Ви не можете надсилати повідомлення в цей чат.',
  threadLost: 'Повідомлення, на яке це відповідь, видалено.',
  failed: 'Не вдалося надіслати.',
  goneRoom: 'Чат, у якому вас більше немає',
  inThread: 'Відповідь у гілці',
  past: 'Цей час уже минув.',
  couldNot: 'Не вдалося запланувати повідомлення. Спробуйте ще раз.',
  couldNotSend: 'Не вдалося надіслати повідомлення. Спробуйте ще раз.',
}
