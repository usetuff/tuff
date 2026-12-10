import { one, say } from '../data/words.js'

/**
 * Bringing a room's history from Slack — `ui/SlackImport.tsx`. The help
 * names Slack's own buttons, so its French is what Slack says in French.
 */
export const SLACK_IMPORT = say('slackImport', 'SLACK_IMPORT', {
  noChannels: 'There are no channels in that export.',
  notAnExport: 'Couldn’t read this file as a Slack export. Use the .zip from Import & export data in Slack.',
  stopped: 'The import stopped partway. Messages that arrived are kept, but the rest can’t be added here.',
  /** Written into a message whose file Slack would not give. */
  attachedInSlack: (name: string) => `Attached in Slack: ${name}`,
  importFromSlack: 'Import from Slack',
  howTo: 'How to export from Slack',
  progress: (done: number, of: number, what: 'files' | 'messages') => `${done} of ${of} ${what}`,
  brings: 'Imports threads, names, times and files.',
  import: 'Import',
  days: (n: number) => (one(n) ? '1 day' : `${n} days`),
  gotIt: 'Got it',
  freePlan:
    'A standard export includes public channels only. Private channels and direct messages need a paid Slack plan and Slack’s approval to export all conversations. On Slack’s free plan, the export covers the last 90 days of messages and files.',

  /* The steps, and Slack's screens as they are drawn in them. */
  step1: 'Open workspace settings',
  step1Said:
    'In Slack on a computer, click Admin in the sidebar, then Workspace settings. Only owners and admins of the Slack workspace can do this.',
  home: 'Home',
  dms: 'DMs',
  admin: 'Admin',
  manageMembers: 'Manage members',
  workspaceSettings: 'Workspace settings',
  billing: 'Billing',
  step2: 'Security → Import & export data',
  step2Said: 'Workspace settings opens in your browser. Open the Security tab and click Import & export data.',
  settings: 'Settings',
  security: 'Security',
  permissions: 'Permissions',
  authentication: 'Authentication',
  importExport: 'Import & export data',
  step3: 'Choose dates and click Start Export',
  step3Said:
    'On the Export tab, choose a date range or keep Entire history, then click Start Export. Slack creates the file in the background.',
  export: 'Export',
  dateRange: 'Export date range: Entire history ▾',
  startExport: 'Start Export',
  step4: 'Download the .zip',
  step4Said: 'Slack emails you when it’s ready. Open the link in the email and click Ready for download to save the .zip.',
  exportReady: '✉ Your Slack export is ready',
  workspaceExport: 'Workspace export · .zip',
  readyForDownload: 'Ready for download',
  step5: 'Import it here',
  step5Said: 'Back here, click Import from Slack, choose the .zip, select the channel and click Import.',
  exampleChannel: '◉ #general · 120 days',
})
