import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: 'Створювати завдання',
  deleteTasks: 'Видаляти завдання',
  createChannels: 'Створювати канали',
  deleteChannels: 'Видаляти канали',
  editOthers: 'Редагувати чужі завдання',
  changeSettings: 'Змінювати налаштування',
  editOthersHint: 'А також чужі оголошення, документи й коментарі',
  deleteTasksHint: 'А також чужі документи, файли й посилання',
}
