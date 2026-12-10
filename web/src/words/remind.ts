import { say } from '../data/words.js'

/**
 * Remind me, on a task — `ui/RemindMe.tsx`.
 * As Todoist, Asana and Gmail's snooze say it: *Rappel*, *Plus tard dans
 * la journée*, *Semaine prochaine*, *Choisir une date et une heure*.
 */
export const REMIND = say('remind', 'REMIND', {
  reminder: 'Reminder',
  remindMe: 'Remind me',
  /* "Reminder: Tomorrow, 9:00" — on the bar's bell and at the head of its menu. */
  reminderSet: (when: string) => `Reminder: ${when}`,
  noReminder: 'No reminder set',
  remindMeAbout: (title: string) => `Remind me about ${title}`,
  laterToday: 'Later today',
  tomorrow: 'Tomorrow',
  nextWeek: 'Next week',
  pick: 'Pick a date and time',
  date: 'Date',
  time: 'Time',
  set: 'Set reminder',
  remove: 'Remove reminder',
  today: 'Today',
  /* "Tomorrow, 9:00", "Demain, 9:00". */
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'That time has passed.',
  couldNotSet: 'Couldn’t set the reminder. Try again.',
})
