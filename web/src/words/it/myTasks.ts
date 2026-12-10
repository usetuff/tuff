import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: 'Assegnate',
  created: 'Create',
  subscribed: 'Seguite',
  noneAssigned: 'Nessuna attività assegnata a te',
  noneAssignedBody: 'Qui compaiono le attività assegnate a te in qualsiasi progetto.',
  noneCreated: 'Nessuna attività creata da te',
  noneCreatedBody: 'Qui compaiono le attività che crei in qualsiasi progetto.',
  noneSubscribed: 'Nessuna attività seguita',
  noneSubscribedBody: 'Segui le attività che crei o commenti, e compaiono qui.',
  noActivity: 'Ancora niente in cronologia',
  noActivityBody: 'Qui compaiono le attività che crei, modifichi, completi o commenti, a partire dalle più recenti.',
}
