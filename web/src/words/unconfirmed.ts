import { say } from '../data/words.js'

/**
 * Workspaces joined before the address was confirmed — `ui/Unconfirmed.tsx`,
 */
export const UNCONFIRMED = say('unconfirmed', 'UNCONFIRMED', {
  title: 'Check your workspaces',
  body: 'Your account joined these workspaces before you confirmed your email. If that wasn’t you, someone else used your account there, and what they posted shows your name.',
  hint: 'Join the ones you know. Leave the others.',
  join: 'Join',
  leave: 'Leave',
  owner: 'You own this workspace.',
  couldntSave: 'Couldn’t save. Try again.',
})
