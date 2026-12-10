import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: 'Создавать задачи',
  deleteTasks: 'Удалять задачи',
  createChannels: 'Создавать каналы',
  deleteChannels: 'Удалять каналы',
  editOthers: 'Изменять чужие задачи',
  changeSettings: 'Менять настройки',
  editOthersHint: 'А также чужие объявления, документы и комментарии',
  deleteTasksHint: 'А также чужие документы, файлы и ссылки',
}
