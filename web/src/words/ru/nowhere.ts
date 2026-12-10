import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'Нет рабочих пространств',
  body: 'Вы пока не состоите ни в одном рабочем пространстве.',
  create: 'Создать рабочее пространство',
  cantCreate: 'Попросите кого-нибудь пригласить вас в своё рабочее пространство.',
  invited: 'Приглашения',
  join: 'Присоединиться',
  fromEmail: (host: string) => `Откройте ссылку из письма · ${host}`,
  joining: 'Подключение…',
  couldntJoin: 'Не удалось присоединиться. Попробуйте ещё раз.',
  signedInAs: (email: string) => `Вы вошли как ${email}`,
  signOut: 'Выйти',
  deleteAccount: 'Удалить аккаунт',
}
