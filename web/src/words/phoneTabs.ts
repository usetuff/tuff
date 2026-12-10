import { say } from '../data/words.js'

/** A phone's tabs, its More screen — `ui/PhoneTabs.tsx`. */
export const PHONE_TABS = say('phoneTabs', 'PHONE_TABS', {
  places: 'Places',
  tasks: 'Tasks',
  /* The place, every room — not a project's tab, which is "Discussion". */
  chat: 'Chat',
  more: 'More',
  search: 'Search',
  workspaceSettings: 'Workspace settings',
  accountSettings: 'Account settings',
})
