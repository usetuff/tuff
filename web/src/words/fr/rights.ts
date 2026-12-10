import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: 'Créer des tâches',
  deleteTasks: 'Supprimer des tâches',
  createChannels: 'Créer des canaux',
  deleteChannels: 'Supprimer des canaux',
  editOthers: 'Modifier les tâches des autres',
  changeSettings: 'Modifier les paramètres',
  editOthersHint: 'Ainsi que leurs annonces, documents et commentaires',
  deleteTasksHint: 'Ainsi que les documents, fichiers et liens des autres',
}
