import { one, say } from '../data/words.js'

/** Every project, the archive and the bin — `ui/Projects.tsx`. */
export const PROJECTS_SAID = say('projects', 'PROJECTS_SAID', {
  noProjectsYet: 'No projects yet.',
  whatAProjectIs: 'A project keeps its tasks, chat, docs and announcements in one place.',
  archive: 'Archive',
  /* A project row's own menu, by its ⋯ — `ui/Projects.tsx`. */
  more: 'More',
  moveToBin: 'Move to bin',
  unarchive: 'Unarchive',
  restore: 'Restore',
  deletePermanently: 'Delete permanently',
  pressAgain: 'Press again',
  archivedOn: (day: string) => `archived ${day}`,
  deletedOn: (day: string, left: string) => `deleted ${day} · ${left}`,
  lessThanADay: 'less than a day left',
  daysLeft: (n: number) => (one(n) ? '1 day left' : `${n} days left`),
})
