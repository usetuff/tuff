import { say } from '../data/words.js'

/** Notifications on this browser — `data/push.ts`: what it calls this machine, and the test notification. */
export const PUSH = say('push', 'PUSH', {
  unknownSystem: 'an unknown system',
  aBrowser: 'A browser',
  browserOn: (what: string, where: string) => `${what} on ${where}`,
  probeTitle: 'Notifications are on',
  probeBody: 'This is a test notification.',
})
