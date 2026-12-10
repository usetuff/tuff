import { say } from '../data/words.js'

/** A project's channels nobody is in any more — `ui/projectSettings/emptyChannels.tsx`. */
export const EMPTY_CHANNELS = say('emptyChannels', 'EMPTY_CHANNELS', {
  head: 'Empty channels',
  nobody: 'Nobody is in this channel',
  open: 'Open to the project',
  remove: 'Delete',
  reveals: (project: string) => `Everyone on ${project} will see this channel’s messages and files.`,
  cancel: 'Cancel',
  failed: 'Couldn’t change the channel. Try again.',
})
