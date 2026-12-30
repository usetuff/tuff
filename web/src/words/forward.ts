import { say } from '../data/words.js'

/** A message sent on to another channel or person — `ui/chat/forwardWindow.tsx`. */
export const FORWARD = say('forward', 'FORWARD', {
  /** In a message's menu, and the window's button. */
  forward: 'Forward',
  head: 'Forward message',
  find: 'Channel or person',
  channels: 'Channels',
  people: 'People',
  nothing: 'Nobody and nothing by that name.',
  note: 'Add a note',
  /** The message is from a closed channel or a direct chat, and nothing is chosen yet. */
  closed: 'This message is from a private conversation.',
  /** `who` is a person's name. */
  oneWillRead: (who: string) => `${who} will be able to read this message and open its files.`,
  /** The same, of a message with no files. */
  oneWillReadOnly: (who: string) => `${who} will be able to read this message.`,
  /** `where` is a channel, "#general", or a group's names. */
  everyoneWillRead: (where: string) => `Everyone in ${where} will be able to read this message and open its files.`,
  /** The same, of a message with no files. */
  everyoneWillReadOnly: (where: string) => `Everyone in ${where} will be able to read this message.`,
  /** On the toast, beside Undo. */
  sent: (where: string) => `Forwarded to ${where}`,
  /** Over the words, on the message that carries them. */
  forwarded: 'Forwarded',
  /** Pressed to go to the original. `where` is a channel, "#general". */
  from: (where: string) => `From ${where}`,
  fromDirect: 'From a direct message',
  full: 'This workspace is out of storage, so the files can’t be sent.',
  failed: 'Couldn’t forward this message. Try again.',
})
