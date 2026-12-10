import { say } from '../data/words.js'

/** My tasks — `ui/MyTasks.tsx`. */
export const MY_TASKS = say('myTasks', 'MY_TASKS', {
  assigned: 'Assigned',
  created: 'Created',
  subscribed: 'Subscribed',
  noneAssigned: 'No tasks assigned to you',
  noneAssignedBody: 'Tasks assigned to you in any project appear here.',
  noneCreated: 'No tasks created by you',
  noneCreatedBody: 'Tasks you create in any project appear here.',
  noneSubscribed: 'No subscribed tasks',
  noneSubscribedBody: 'You’re subscribed to tasks you create or comment on, and they appear here.',
  noActivity: 'No activity yet',
  noActivityBody: 'Tasks you create, change, finish or comment on appear here, newest first.',
})
