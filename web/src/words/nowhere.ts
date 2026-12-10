import { say } from '../data/words.js'

/** A session in no workspace — `ui/Nowhere.tsx`. */
export const NOWHERE = say('nowhere', 'NOWHERE', {
  title: 'No workspaces',
  body: 'You’re not in any workspace yet.',
  create: 'Create workspace',
  cantCreate: 'Ask someone to invite you to their workspace.',
  invited: 'Invitations',
  join: 'Join',
  /* One mailed to a workspace's own domain, taken there from its email. */
  fromEmail: (host: string) => `Use the email’s link · ${host}`,
  joining: 'Joining…',
  couldntJoin: 'Couldn’t join. Try again.',
  signedInAs: (email: string) => `Signed in as ${email}`,
  signOut: 'Sign out',
  deleteAccount: 'Delete account',
})
