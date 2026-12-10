import { say } from '../data/words.js'

/** A project's tasks on a scale of days — `ui/tasks/timelineView.tsx`, */
export const TIMELINE = say('timeline', 'TIMELINE', {
  /* The third drawing, beside List and Board. */
  timeline: 'Timeline',

  /* In the View panel: the scale, and the way back to today. */
  scale: 'Scale',
  weeks: 'Weeks',
  months: 'Months',
  today: 'Today',

  /* The names column's edge. */
  namesWidth: 'Width of the task names',

  /* A band, which is a list. */
  fold: (list: string) => `Collapse ${list}`,
  unfold: (list: string) => `Expand ${list}`,

  /* What a bar is, for whoever cannot see it. */
  span: (title: string, from: string, to: string) => `${title}, ${from} to ${to}`,
  /* A bar's right-click: its dates taken off. */
  clearDates: 'Remove dates',
  /* A bar off the window's edge, pressed to bring it into view. */
  showDates: (day: string) => `Show dates · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, due ${day}`,
  startOnly: (title: string, day: string) => `${title}, starts ${day}`,
})
