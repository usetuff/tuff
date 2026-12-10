import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: 'Attribuées',
  created: 'Créées',
  subscribed: 'Suivies',
  noneAssigned: 'Aucune tâche ne vous est attribuée',
  noneAssignedBody: 'Les tâches qui vous sont attribuées, dans tous les projets, apparaissent ici.',
  noneCreated: 'Vous n’avez créé aucune tâche',
  noneCreatedBody: 'Les tâches que vous créez, dans tous les projets, apparaissent ici.',
  noneSubscribed: 'Aucune tâche suivie',
  noneSubscribedBody: 'Vous suivez les tâches que vous créez ou commentez, et elles apparaissent ici.',
  noActivity: 'Aucune activité pour l’instant',
  noActivityBody: 'Les tâches que vous créez, modifiez, terminez ou commentez apparaissent ici, des plus récentes aux plus anciennes.',
}
