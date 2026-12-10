import { say } from '../data/words.js'

/** An event's window, and an event on the calendar — `ui/EventWindow.tsx`,
    French from Google Agenda's and Outlook's. */
export const EVENTS = say('events', 'EVENTS', {
  /* The window's head, and its two tabs when days were drawn. */
  newEvent: 'New event',
  event: 'Event',
  task: 'Task',
  /* The title, before anything is typed. */
  name: 'Type the name of the event…',
  /* Its facts. */
  starts: 'Starts',
  ends: 'Ends',
  allDay: 'All day',
  timeZone: 'Time zone',
  startTime: 'Start time',
  endTime: 'End time',
  startDate: 'Start date',
  endDate: 'End date',
  /* Who it is for: the window's line is short, as the task window's are. */
  participants: 'People',
  addParticipant: 'Add someone',
  removeParticipant: (name: string) => `Remove ${name}`,
  link: 'Link',
  linkHint: 'Paste a call’s link',
  join: 'Join',
  editLink: 'Edit link',
  repeat: 'Repeat',
  dontRepeat: 'Don’t repeat',
  /* When its people are reminded — Apple Calendar's and Outlook's words. */
  reminder: 'Reminder',
  reminderNone: 'None',
  reminderAtStart: 'At start',
  reminderMinutesBefore: (n: number) => `${n} minutes before`,
  reminderHourBefore: '1 hour before',
  reminderDayBefore: '1 day before',
  reminderOnTheDay: 'On the day (9:00)',
  reminderDayBeforeMorning: '1 day before (9:00)',
  notes: 'Add notes',
  /* The buttons. */
  add: 'Add event',
  save: 'Save',
  delete: 'Delete event',
  toAdd: '⌘↵ to add',
  toSave: '⌘↵ to save',
  /* What a refusal says. */
  endBeforeStart: 'The end is before the start.',
  badLink: 'A link starts with http:// or https://.',
  couldntSave: 'Couldn’t save. Check your connection and try again.',
  /* A repeat moves and goes with the event. */
  series: 'Changes apply to every repeat.',
  /* Read-only, for who may not change it. */
  readOnly: 'You can’t change this event.',
  gone: 'This event was deleted.',
  /* Undo's toast, and the right-click. */
  deleted: 'Event deleted',
  /* For whoever cannot see the bar: its name and when. */
  on: (title: string, when: string) => `${title}, ${when}`,
})
