import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'Немає робочих просторів',
  body: 'Ви ще не входите в жоден робочий простір.',
  create: 'Створити робочий простір',
  cantCreate: 'Попросіть когось запросити вас до свого робочого простору.',
  invited: 'Запрошення',
  join: 'Приєднатися',
  fromEmail: (host: string) => `Скористайтеся посиланням з листа · ${host}`,
  joining: 'Приєднання…',
  couldntJoin: 'Не вдалося приєднатися. Спробуйте ще раз.',
  signedInAs: (email: string) => `Ви ввійшли як ${email}`,
  signOut: 'Вийти',
  deleteAccount: 'Видалити акаунт',
}
