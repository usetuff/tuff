import { say } from '../data/words.js'

/** A person's card — `ui/PersonCard.tsx`. Tasks are feminine. */
export const PERSON_CARD = say('personCard', 'PERSON_CARD', {
  about: (name: string) => `About ${name}`,
  openTheirPage: 'Open their page in People & Agents',
  couldNotLoad: 'Couldn’t load this profile.',
  removed: 'No longer in this workspace',
  removedSays: 'Their messages and tasks stay where they were. They can’t sign in to this workspace.',
  localTime: (clock: string) => `${clock} local time`,
  message: 'Message',
  projectsYouShare: 'Projects you share',
  nOpen: (n: number) => `${n} open`,
  nOverdue: (n: number) => `${n} overdue`,
  nDone: (n: number) => `${n} done in 30 days`,
  assignedTo: (self: boolean, name: string, n: number) => `Assigned to ${self ? 'you' : name} · ${n} open`,
})
