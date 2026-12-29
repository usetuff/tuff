import { say } from '../data/words.js'

/** The palette, over the work and as a phone's Search page — `ui/Palette.tsx`. */
export const PALETTE = say('palette', 'PALETTE', {
  /* What sort of thing a recent row is. */
  project: 'Project',
  person: 'Person',
  room: 'Chat',
  screen: 'Screen',
  task: 'Task',
  post: 'Announcement',
  doc: 'Doc',
  query: 'Search',
  /* The groups the rows are listed under. */
  recent: 'Recent',
  owner: 'Owner',
  /* The place, every room — not a project's tab, which is "Discussion". */
  chat: 'Chat',
  goTo: 'Go to',
  results: 'Results',
  create: 'Create',
  thisTask: 'This task',
  newTask: (t: string) => `New task “${t}”`,
  /* `blocked by RED-12` typed with a task open. */
  blockedBy: (handle: string) => `Blocked by ${handle}`,
  typeToSearch: 'Type to search.',
  noResults: 'No results.',
  /* The keys at the foot, in the lower case the English has. */
  esc: 'esc',
  close: 'close',
  move: 'move',
  open: 'open',
  /** Narrowing what was said. Slack's words. */
  fromAnyone: 'From anyone',
  from: 'From',
  hasLink: 'Has a link',
  hasFile: 'Has a file',
  inThreads: 'In threads',
  newestFirst: 'Newest first',
  oldestFirst: 'Oldest first',
  sortBy: 'Sort',
  /** When it was made — `docs/specs/palette.md`, "From when". */
  when: 'When',
  anyTime: 'Any time',
  pastWeek: 'Past 7 days',
  pastMonth: 'Past 30 days',
  pastYear: 'Past year',
  customDates: 'Choose dates…',
  fromDay: 'From',
  toDay: 'To',
})
