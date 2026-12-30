import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Быстрые действия',
  on: (handle: string) => `Быстрые действия · ${handle}`,
  mine: 'Ваши',
  projects: 'Общие в проекте',
  none: 'Сохраните просьбу, которую часто отправляете: «Проверь это» или «Напиши тесты».',
  add: 'Новое быстрое действие',
  edit: (name: string) => `Изменить: ${name}`,
  name: 'Название',
  text: 'Что попросить',
  agent: 'Агент',
  noAgent: 'Без агента',
  shared: 'Для всех в проекте',
  send: 'Отправить комментарием',
  sent: 'Отправлено',
  agentGone: 'Его агента нет в этом проекте.',
  tooMany: 'Можно хранить до 20. Сначала удалите одно.',
  failed: 'Не получилось. Попробуйте ещё раз.',
}
