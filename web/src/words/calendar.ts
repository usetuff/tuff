import { say } from '../data/words.js'

/** A project's tasks, and My Tasks, on the days they are on —
    `ui/tasks/calendarView.tsx`. */
export const CALENDAR = say('calendar', 'CALENDAR', {
  /* The fourth drawing, after Timeline; and My Tasks' switch. */
  calendar: 'Calendar',

  /* In the View panel: which lists' tasks it shows. */
  status: 'Status',
  /* In the View panel: how much of it at once. */
  month: 'Month',
  week: 'Week',
  /* The days with something on them, as a list. */
  agenda: 'Agenda',
  tomorrow: 'Tomorrow',
  /* What the calendar shows: its tasks, its events, or both. */
  show: 'Show',
  showTasks: 'Tasks',
  showEvents: 'Events',
  /* Whose, when the calendar shows events alone: who is on them. */
  people: 'People',
  /* The switches at the panel's foot. */
  showOnTask: 'Show on each task',
  /* The switch for a repeating task's faint next repeat. */
  repeats: 'Repeats',

  /* The month's head. */
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  previousWeek: 'Previous week',
  nextWeek: 'Next week',

  /* The tray beside the month. */
  noDate: 'No date',
  noneWithoutDate: 'Every task has a date',

  /* A day with more than its cell holds. */
  more: (n: number) => `+${n} more`,
  /* A day's + under the pointer. */
  addOn: (day: string) => `Add task on ${day}`,
  addEventOn: (day: string) => `Add event on ${day}`,

  /* On a phone: a month with nothing on it. */
  nothingThisMonth: 'Nothing this month',
  nothingThisMonthBody: 'Tasks with a date show here.',
  /* The agenda with nothing in it. */
  agendaEmpty: 'Nothing on the calendar',
  agendaEmptyEvents: 'Events you add show here, day by day.',
  agendaEmptyBoth: 'Events and tasks with a date show here, day by day.',
  agendaEmptyTasks: 'Tasks with a date show here, day by day.',
})
