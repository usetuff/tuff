import { say } from '../data/words.js'

/** Bringing work across from ClickUp — `ui/import/ClickUp.tsx`. */
export const IMPORT_CLICKUP = say('importClickUp', 'IMPORT_CLICKUP', {
  hint: 'Each list becomes a project, with its tasks, statuses, tags, subtasks, checklists and comments.',
  key: 'ClickUp API token',
  where: 'Make one in ClickUp → Settings → Apps → API Token. It’s used for this import only and deleted when it ends.',
  token: 'API token',
  findLists: 'Find lists',
  next: 'Next',
  chooseAll: (name: string) => `Choose every list in ${name}`,
  tooMany: 'Choose fifty lists at most.',
  pace: 'ClickUp’s smaller plans allow about 2,000 tasks an hour.',
})
