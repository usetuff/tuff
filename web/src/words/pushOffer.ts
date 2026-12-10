import { say } from '../data/words.js'

/** The offer of notifications over a room — `ui/PushOffer.tsx`. */
export const PUSH_OFFER = say('pushOffer', 'PUSH_OFFER', {
  turnOnNotifications: 'Turn on notifications',
  getOne: 'Get a notification when somebody writes to you.',
  notNow: 'Not now',
  turnOn: 'Turn on',
})
