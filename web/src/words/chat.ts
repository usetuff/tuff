import { one, say } from '../data/words.js'

/** A room, its thread and its people — `ui/Chat.tsx`. */
export const CHAT = say('chat', 'CHAT', {
  today: 'Today',
  yesterday: 'Yesterday',
  back: 'Back',
  /** A conversation beside the work. */
  openInChat: 'Open in Chat',
  close: 'Close',
  openBeside: 'Open beside',
  messageWho: (name: string) => `Message ${name}`,
  findInConversation: 'Find in this conversation',
  findInChannel: 'Find in this channel',
  /** What the row of faces says: the names, or how many. */
  peopleCount: (n: number) => `${n} people`,
  wholeProject: ' · everyone on the project',
  /** After the first name, on a phone: how many more are in the room. */
  moreNames: (n: number) => `+${n}`,
  noMessagesYet: 'No messages yet',
  projectCanSee: 'Everyone on this project can see this chat.',
  channelCanSee: 'Only people in this channel can see it.',
  conversationCanSee: 'Only people in this conversation can see it.',
  newMessages: (n: number) => (one(n) ? '1 new message' : `${n} new messages`),
  noMatch: (q: string) => `No messages match “${q}”.`,
  hitCount: (n: number, more: boolean) => `${n}${more ? '+' : ''} ${one(n) ? 'message' : 'messages'}`,
  hitWhen: (day: string, time: string, inThread: boolean) => `${day}, ${time}${inThread ? ' · in a thread' : ''}`,
  showMore: 'Show more',
  /** What was shared in a room. */
  shared: 'Media, files and links',
  closeShared: 'Close media, files and links',
  sharedMedia: 'Media',
  sharedFiles: 'Files',
  sharedLinks: 'Links',
  noMedia: 'No photos or videos yet',
  noFiles: 'No files yet',
  noLinks: 'No links yet',
  /** Under the empty tab: where they come from. */
  sharedHint: 'What people send here shows up in this list.',
  /** On a row: who sent it and when. */
  sharedBy: (name: string, when: string) => `${name} · ${when}`,
  showInChat: 'Show in chat',
  openLink: 'Open link',
  placeholder: (name: string) => `Message ${name}`.trim(),
  /** A task made from a message with no words in it. */
  messageFrom: (name: string) => `Message from ${name}`,
  everyoneOnProject: 'Everyone on the project',
  onlyYou: 'Only you',
  selected: (n: number) => `${n} selected`,
  clear: 'Clear',
  selectAll: 'Select all',
  wasDeleted: 'This message was deleted.',
  /** Who reacted: "You", "Sam and You" — "Vous", "Sam et vous" mid-list. */
  you: 'You',
  youAfter: 'You',
  someone: 'Someone',
  andLast: (first: string, last: string) => `${first} and ${last}`,
  andOthers: (first: string, n: number) => `${first} and ${n} others`,
  /** After the names in bold, under the pill. The French verb agrees with
      who: *vous avez*, *Sam a*, *Sam et Robin ont*. */
  reacted: (_you: boolean, _many: boolean) => ' reacted',
  reactedWith: (who: string, emoji: string, _you: boolean, _many: boolean) => `${who} reacted with ${emoji}`,
  addReaction: 'Add a reaction',
  /* The ⋯ menu's row: the room unread again from this message.
     Slack's words. */
  markUnread: 'Mark unread',
  /** The line over a room's history. */
  pinnedMessages: (n: number) => (n === 1 ? '1 pinned message' : `${n} pinned messages`),
  pinnedFile: 'A file',
  /* A day's line, pressed. Slack's menu on
     the same line says "Jump to…"; its French and Portuguese "Accéder à" and
     "Ir para". */
  jumpToDate: 'Jump to a date',
  weekAgo: 'A week ago',
  monthAgo: 'A month ago',
  pickDate: 'Pick a date…',
  /* Somewhere in the past, back to the newest. */
  toRecent: 'Jump to recent',
  fromSlack: 'from Slack',
  edited: '(edited)',
  uploading: 'Uploading the file…',
  madeIntoTask: 'Made into a task',
  reactWith: (emoji: string) => `React with ${emoji}`,
  replyInThread: 'Reply in thread',
  moreActions: 'More actions',
  copyMessageLink: 'Copy link',
  /** A phone's sheet over a held message. */
  messageActions: 'Message actions',
  copyText: 'Copy text',
  selectText: 'Select text',
  textCopied: 'Text copied',
  couldNotCopyText: 'Couldn’t copy the text',
  noLongerHere: (who: string) =>
    `${!who ? 'They are' : who.includes(',') ? `${who} are` : `${who} is`} no longer in this workspace. You can still read what was said here.`,
  linkCopied: 'Link copied',
  couldNotCopy: 'Couldn’t copy the link',
  /** How long since a thread last moved. */
  justNow: 'just now',
  minutesAgo: (n: number) => `${n}m ago`,
  hoursAgo: (n: number) => `${n}h ago`,
  daysAgo: (n: number) => `${n}d ago`,
  onDay: (d: string) => d,
  replies: (n: number) => (one(n) ? '1 reply' : `${n} replies`),
  lastReply: (when: string) => `Last reply ${when}`,
  deleteForEveryone: 'Delete this message for everyone?',
  editMessage: 'Edit message',
  deleteMessage: 'Delete message',
  thread: 'Thread',
  closeThread: 'Close thread',
  reply: 'Reply…',
  peopleInChat: (said: string) => `People in this chat: ${said}`,
  people: (n: number) => (one(n) ? '1 person' : `${n} people`),
  youMark: ' · you',
  owner: 'Owner',
  messageTo: (name: string) => `Message ${name}`,
  /** Under the line, who is writing. */
  typing: (names: string[]) =>
    names.length > 3
      ? 'Several people are typing…'
      : names.length === 1
        ? `${names[0]} is typing…`
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} are typing…`,
  /** Under the line, an agent at work there. */
  working: (names: string[]) =>
    names.length > 3
      ? 'Several agents are working…'
      : names.length === 1
        ? `${names[0]} is working…`
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} are working…`,
  /** And what it says it is doing, in its own words. */
  agentDoing: (name: string, doing: string) => `${name} · ${/[….!?]$/.test(doing) ? doing : `${doing}…`}`,
  /** A reply sent to the room as well — `docs/specs/chat-threads.md`. */
  alsoSendTo: (room: string) => `Also send to ${room}`,
  /** Over the line, how many questions wait on the reader. */
  questionsWaiting: (n: number) => `${n} waiting`,
  repliedToThread: 'replied to a thread:',
  alsoSentToRoom: 'Also sent to the channel',
  /** A message quoted into the line — `docs/specs/chat-composer.md`. */
  quote: 'Quote',
  quoteSelected: 'Quote selected text',
  viewMessage: 'View message',
  /** A message posted by an incoming webhook. */
  app: 'App',
})
