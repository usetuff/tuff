import { say } from '../data/words.js'

/** Under what is being written, when there is a key in it — `ui/KeyLine.tsx`. */
export const SECRETS = say('secrets', 'SECRETS', {
  inProject: 'This looks like a key. Agents and everyone on the project will see it.',
  /** In a room of no project: a direct message, a channel beside the projects. */
  inRoom: 'This looks like a key. Agents and everyone in this chat will see it.',
  removeIt: 'Remove it',
  sendAnyway: 'Send anyway',
  /** On an open task's description, which saves as it is typed. */
  keepIt: 'Keep it',
})
