import { say } from '../data/words.js'

/**
 * Scheduled messages. As Slack and
 * Gmail say it: *Schedule message*, *Custom time*, *Send now*; in French,
 * *Programmer l’envoi*, *Heure personnalisée*, *Envoyer maintenant*.
 */
export const SCHEDULED = say('scheduled', 'SCHEDULED', {
  /* The head of the chevron's menu. */
  schedule: 'Schedule message',
  /* The chevron beside the send arrow, as Slack names it — and not a name
     with "message" in it, which is the line's own. */
  later: 'Schedule for later',
  /* "Tomorrow at 9:00", "Monday at 9:00 AM" — the time on the person's clock. */
  tomorrowAt: (time: string) => `Tomorrow at ${time}`,
  mondayAt: (time: string) => `Monday at ${time}`,
  custom: 'Custom time',
  set: 'Schedule',
  /* Over the line, and on the Chat page. */
  heading: 'Scheduled',
  /* "Sends Tomorrow, 9:00". */
  sends: (when: string) => `Sends ${when}`,
  sendNow: 'Send now',
  edit: 'Edit',
  reschedule: 'Change time',
  remove: 'Delete',
  seeAll: (n: number) => `See all ${n}`,
  /* Why one was not sent — kept with its words on the Chat page. */
  notSent: 'Not sent',
  roomLost: 'You can’t send messages in that room.',
  threadLost: 'The message it replies to was deleted.',
  failed: 'It couldn’t be sent.',
  goneRoom: 'A chat you’re no longer in',
  inThread: 'Reply in a thread',
  past: 'That time has passed.',
  couldNot: 'Couldn’t schedule the message. Try again.',
  couldNotSend: 'Couldn’t send the message. Try again.',
})
