import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Швидкі дії',
  on: (handle: string) => `Швидкі дії · ${handle}`,
  mine: 'Ваші',
  projects: 'Спільні в проєкті',
  none: 'Збережіть прохання, яке часто надсилаєте: «Перевір це» або «Напиши тести».',
  add: 'Нова швидка дія',
  edit: (name: string) => `Змінити: ${name}`,
  name: 'Назва',
  text: 'Що попросити',
  agent: 'Агент',
  noAgent: 'Без агента',
  shared: 'Для всіх у проєкті',
  send: 'Надіслати коментарем',
  sent: 'Надіслано',
  agentGone: 'Її агента немає в цьому проєкті.',
  tooMany: 'Можна зберігати до 20. Спершу видаліть одну.',
  failed: 'Не вдалося. Спробуйте ще раз.',
}
