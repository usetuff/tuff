import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: 'Мені',
  created: 'Створені',
  subscribed: 'Підписки',
  noneAssigned: 'Вам не призначено завдань',
  noneAssignedBody: 'Тут з’являються завдання, призначені вам у будь-якому проєкті.',
  noneCreated: 'Ви ще не створили завдань',
  noneCreatedBody: 'Тут з’являються завдання, які ви створюєте в будь-якому проєкті.',
  noneSubscribed: 'Немає завдань, на які ви підписані',
  noneSubscribedBody: 'Ви підписані на завдання, які створюєте чи коментуєте, і вони з’являються тут.',
  noActivity: 'Активності поки немає',
  noActivityBody: 'Тут з’являються завдання, які ви створюєте, змінюєте, виконуєте чи коментуєте, — спершу найновіші.',
}
