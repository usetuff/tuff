import { say } from '../data/words.js'

/** A project's time log — `ui/TimeLog.tsx`. */
export const TIME_LOG = say('timeLog', 'TIME_LOG', {
  /* The door, in the Hours section of the project's settings. */
  open: 'Open time log',
  /* The page's title: where it is under, and what it is. */
  back: 'Settings',
  title: 'Time log',
  when: 'Dates',
  thisWeek: 'This week',
  lastWeek: 'Last week',
  thisMonth: 'This month',
  lastMonth: 'Last month',
  custom: 'Custom',
  from: 'From',
  to: 'To',
  total: 'Total',
  people: 'People',
  everyone: 'Everyone',
  noTask: 'No task',
  deletedTask: 'Deleted task',
  someone: 'Someone',
  nothing: 'No time logged in these dates.',
  nothingTheirs: (name: string) => `${name} logged no time in these dates.`,
  more: 'Show more',
  couldNotLoad: 'Couldn’t load the time log. Try again.',
  /* For whoever cannot see the row: whose sum it is, and that it narrows. */
  onlyTheirs: (name: string) => `Show only ${name}’s time`,
})
