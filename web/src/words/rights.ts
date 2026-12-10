import { say } from '../data/words.js'

/** What each permission on a project is called — `data/rights.ts`. */
export const RIGHTS_SAID = say('rights', 'RIGHTS_SAID', {
  createTasks: 'Create tasks',
  deleteTasks: 'Delete tasks',
  createChannels: 'Create channels',
  deleteChannels: 'Delete channels',
  editOthers: 'Edit others’ tasks',
  changeSettings: 'Change settings',
  editOthersHint: 'Also their announcements, documents and comments',
  /* The same right deletes others' rows in Docs. */
  deleteTasksHint: 'Also others’ documents, files and links',
})
