import { one, say } from '../data/words.js'

/** A person's numbers and weeks, and their hours — `ui/Stats.tsx`. Tasks are feminine. */
export const STATS = say('stats', 'STATS', {
  stats: 'Stats',
  open: 'Open',
  overdue: 'Overdue',
  finishedFourWeeks: 'Finished, 4 weeks',
  nOpen: (n: number) => `${n} open`,
  nOverdue: (n: number) => `${n} overdue`,
  /* Short in French: the folded line is one line beside the heading. */
  nFinishedFourWeeks: (n: number) => ` · ${n} finished, 4 weeks`,
  finishedByWeek: 'Finished, by week',
  inTwelveWeeks: (n: number) => `${n} in 12 weeks`,
  thisWeek: 'this week',
  chart: (title: string, said: string) => `${title}: ${said}`,
  hoursThirtyDays: 'Hours, 30 days',
  aTask: 'A task',
  notOnATask: 'Not on a task',
  activity: 'Activity',
  /* `1 action`, `2 actions` — a count and its noun, agreeing. */
  activeDays: (n: number) => `${n} active day${one(n) ? '' : 's'}`,
  actions: (n: number) => `${n} action${one(n) ? '' : 's'}`,
  activityOver: (weeks: number, days: string, actions: string) => `Activity over ${weeks} weeks: ${days}, ${actions}`,
  less: 'Less',
  more: 'More',
})
