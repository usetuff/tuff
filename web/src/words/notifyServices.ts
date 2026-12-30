import { say } from '../data/words.js'

/** Settings › Notifications: a person's own notifications sent to ntfy or Discord — `ui/account/notifyServices.tsx`. */
export const NOTIFY_SERVICES = say('notifyServices', 'NOTIFY_SERVICES', {
  head: 'Other apps',
  ntfyAbout: 'Get your notifications in the ntfy app, from ntfy.sh or your own server.',
  discordAbout: 'Get your notifications in a Discord channel of your own.',
  setUp: 'Set up',
  topicAddress: 'Topic address',
  topicWhere:
    'Subscribe to a topic in the ntfy app and paste its address here. Pick a name that’s hard to guess: anyone who knows it can read your notifications.',
  token: 'Access token, if the topic needs one',
  sharedLimit:
    'ntfy.sh limits how many messages Tuff can send, and everybody here shares that limit. A token from a paid ntfy.sh account gives you your own.',
  willSend: 'You’ll get the same notifications as on your devices: a title and a line about what happened. Quiet hours apply.',
  channelSees: 'Anyone in that channel can read them.',
  sendingTo: (where: string) => `Sending to ${where}`,
  lastSent: (when: string) => `last sent ${when}`,
  nothingYet: 'nothing sent yet',
  test: 'Send a test',
  testSent: 'Test sent. Check that it arrived.',
  failed: 'Couldn’t save. Check your connection and try again.',
  errUnreachable: 'The server isn’t answering.',
  errPrivate: 'That server is on a private network, and Tuff can’t send there.',
  errNotNtfy: 'That server doesn’t answer like ntfy. Check the address.',
  errBusy: 'The service is getting too many messages.',
  errMessage: 'The service didn’t accept the last notification.',
  errOther: 'The last notification didn’t arrive.',
  trying: 'Tuff will try again.',
  endRefused: 'Stopped: ntfy refused the topic or the token. Set it up again.',
  endGone: 'Stopped: that webhook no longer exists. Set it up again.',
  endUnreachable: 'Stopped: nothing got through for three days. Set it up again.',
  endSignedOut: 'Turned off when your devices were signed out. Set it up again.',
  endOther: 'Stopped. Set it up again.',
  alsoStops: 'Signing out of other devices also stops sending your notifications to ntfy and Discord.',
})
