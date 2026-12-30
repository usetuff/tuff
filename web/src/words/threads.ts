import { one, say } from '../data/words.js'

/** The threads somebody is in, in one list — `ui/chat/Threads.tsx`. */
export const THREADS = say('threads', 'THREADS', {
  /* Slack's place for the same thing. */
  head: 'Threads',
  /* Slack's words for it; an announcement's is Subscribe, on its own screen. */
  unfollow: 'Unfollow thread',
  /** On the toast, beside Undo. */
  unfollowed: 'You unfollowed this thread',
  /** Replies not read yet, beside the room's name. */
  fresh: (n: number) => `${n} new`,
  /** The ones between the message and the last three, pressed to open the thread. */
  more: (n: number) => (one(n) ? '1 more reply' : `${n} more replies`),
  /** At the head of the list while a hand is on it. */
  newReplies: 'New replies',
  empty: 'No threads yet',
  emptyAbout: 'Threads you start, reply in or are mentioned in show up here.',
})
