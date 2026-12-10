import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Каждый список становится проектом — с задачами, статусами, тегами, подзадачами, чек-листами и комментариями.',
  key: 'API-токен ClickUp',
  where: 'Создайте его в ClickUp → Settings → Apps → API Token. Он нужен только для этого импорта и удаляется, когда импорт закончится.',
  token: 'API-токен',
  findLists: 'Найти списки',
  next: 'Далее',
  chooseAll: (name: string) => `Выбрать все списки в «${name}»`,
  tooMany: 'Выберите не больше пятидесяти списков.',
  pace: 'Младшие тарифы ClickUp позволяют переносить около 2000 задач в час.',
}
