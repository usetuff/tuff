import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Кожен список стає проєктом зі своїми завданнями, статусами, тегами, підзавданнями, чеклистами й коментарями.',
  key: 'API-токен ClickUp',
  where: 'Створіть його в ClickUp → Settings → Apps → API Token. Він потрібен лише для цього імпорту й видаляється, коли той завершиться.',
  token: 'API-токен',
  findLists: 'Знайти списки',
  next: 'Далі',
  chooseAll: (name: string) => `Вибрати всі списки в «${name}»`,
  tooMany: 'Виберіть не більше п’ятдесяти списків.',
  pace: 'Менші тарифи ClickUp дають змогу імпортувати близько 2000 завдань на годину.',
}
