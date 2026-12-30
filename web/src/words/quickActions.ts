import { say } from '../data/words.js'

/** A request kept to send again — `ui/QuickActions.tsx`. */
export const QUICK = say('quickActions', 'QUICK', {
  quickActions: 'Quick actions',
  /** The window's title, over the task it writes on: `Quick actions · STU-41`. */
  on: (handle: string) => `Quick actions · ${handle}`,
  mine: 'Yours',
  projects: 'The project’s',
  none: 'Save a request you send often, like “Review this” or “Write the tests”.',
  add: 'New quick action',
  edit: (name: string) => `Edit ${name}`,
  name: 'Name',
  text: 'What to ask',
  agent: 'Agent',
  noAgent: 'No agent',
  shared: 'For everyone on the project',
  send: 'Send as a comment',
  sent: 'Sent',
  /** The agent a kept request was for is not here to be asked. */
  agentGone: 'Its agent isn’t on this project.',
  tooMany: 'You can keep up to 20. Delete one first.',
  failed: 'That didn’t work. Try again.',
})
