import { say } from '../data/words.js'

/** A project's Activity — `ui/Activity.tsx`. */
export const ACTIVITY = say('activity', 'ACTIVITY', {
  findIn: 'Find in activity',
  all: 'All',
  noneMatch: (words: string) => `No activity matches “${words}”.`,
  noneIn: (tab: string) => `No activity in ${tab} yet.`,
  emptyBody: 'Everything that happens in this project shows up here, with who did it and when.',
  showMore: 'Show more',
})
