import { say } from '../data/words.js'

/** A new workspace — `ui/NewWorkspace.tsx`. */
export const NEW_WORKSPACE = say('newWorkspace', 'NEW_WORKSPACE', {
  addressTaken: 'That address was just taken.',
  couldntCreate: 'Couldn’t create the workspace. Try again.',
  /* Refused on a server of one's own with sign-up closed. */
  onlyOwners: 'Only this server’s owners can create workspaces.',
  newWorkspace: 'New workspace',
  creating: 'Creating…',
  create: 'Create workspace',
  name: 'Name',
  address: 'Address',
  icon: 'Icon',
  removePicture: 'Remove picture',
  symbol: 'Symbol',
  firstLetter: 'First letter',
  colour: 'Colour',
  uploadPicture: 'Upload picture',
  available: 'Available',
  shape: 'Use 3 to 40 letters, numbers and hyphens.',
  taken: 'Taken.',
  isAvailable: (slug: string) => `${slug} is available`,
  goToWorkspace: 'Go to the workspace',
  skip: 'Skip',
  sending: 'Sending…',
  sendMany: (n: number) => `Send ${n} invitations`,
  sendOne: 'Send invitation',
  isReady: (name: string) => `${name} is ready. Who do you want to invite?`,
  peopleHint: 'Each address gets an email invitation, valid for 7 days.',
  notSentOne: 'This invitation wasn’t sent.',
  notSentMany: (n: number) => `${n} invitations weren’t sent.`,
})
