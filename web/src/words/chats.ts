import { say } from '../data/words.js'

/** The Chats page, every room — `ui/chat/Chats.tsx`. */
export const CHATS = say('chats', 'CHATS', {
  /* The place, every room — not a project's tab, which is "Discussion". */
  head: 'Chat',
  start: 'New chat',
  /* Direct conversations whose other people were removed or deleted their
     account — docs/specs/sidebar.md, "The Chats page". */
  left: 'People who left',
  leftAbout: 'They were removed from the workspace or deleted their account. You can still read these chats.',
  direct: 'Direct',
  /* Only the rooms with something new. Slack's
     filter, and its French and Portuguese; "Mark all as read" is the
     inbox's own words (words/README.md). */
  unread: 'Unread',
  markAllRead: 'Mark all as read',
  noUnread: 'No unread messages',
})
