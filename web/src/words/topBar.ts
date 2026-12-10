import { say } from '../data/words.js'

/** The bar across the top, and the workspace menu — `ui/TopBar.tsx`. */
export const TOP_BAR = say('topBar', 'TOP_BAR', {
  themeSystem: 'Theme: follows the system',
  themeLight: 'Theme: light',
  themeDark: 'Theme: dark',
  back: 'Back',
  notifications: 'Notifications',
  unread: (n: number) => `Notifications, ${n} unread`,
  /* The dot on a workspace's mark. */
  newElsewhere: 'New notifications in another workspace',
  newThere: 'New notifications',
  /* The red dot of a workspace's own domain that stopped. */
  domainStopped: 'Your domain stopped working',
  yourAccount: 'Your account',
  active: 'Active',
  away: 'Away',
  busy: 'Do not disturb',
  accountSettings: 'Account settings',
  help: 'Help',
  workspaceSettings: 'Workspace settings',
  /* A door the workspace's own domain keeps shut, opened at usetuff.com. */
  opensAt: (where: string) => `Opens ${where} in a new tab`,
  role: (r: string | null | undefined) => r,
})
