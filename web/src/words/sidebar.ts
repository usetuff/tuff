import { one, say } from '../data/words.js'

/** The column down the side — `ui/Sidebar.tsx`. */
export const SIDEBAR = say('sidebar', 'SIDEBAR', {
  direct: 'Direct',
  /* The place, every room — not a project's tab, which is "Discussion". */
  chat: 'Chat',
  moreProjects: (n: number) => (one(n) ? '1 more project' : `${n} more projects`),
  moreChats: (n: number) => (one(n) ? '1 more chat' : `${n} more chats`),
  showInList: 'Show in the list',
  hide: 'Hide',
  /** Over the rooms put away, in an open list — `docs/specs/sidebar-hide.md`. */
  hidden: 'Hidden',
  /** Leaving a channel. */
  leaveChannel: 'Leave channel',
  leaveName: (room: string) => `Leave #${room}?`,
  leaveChosen: (room: string) => `You’ll stop seeing #${room}. Someone in it can add you back.`,
  leaveOpen: (room: string) =>
    `#${room} stays open to everyone on the project. It moves to More chats, and you’re only notified when someone mentions you.`,
  leave: 'Leave',
  leaving: 'Leaving…',
  cancel: 'Cancel',
  couldntLeave: 'Couldn’t leave. Try again.',
  showLess: 'Show less',
})
