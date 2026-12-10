import { say } from '../data/words.js'

/** Making a conversation, a channel's settings and how loud it is — `ui/Channels.tsx`. */
export const CHANNELS = say('channels', 'CHANNELS', {
  pickAtLeastOne: 'Select at least one person',
  pickedOf: (n: number, of: number) => `${n} of ${of}`,
  clear: 'Clear',
  selectAll: 'Select all',
  notYourself: 'You can’t remove yourself',
  newConversation: 'New conversation',
  channel: 'Channel',
  directMessage: 'Direct message',
  nameExample: 'e.g. general',
  everyoneInWorkspace: 'Everyone in the workspace',
  everyoneOnProject: 'Everyone on the project',
  whoToMessage: 'Who to message',
  settingsFor: (room: string) => `Channel settings for ${room}`,
  channelName: 'Channel name',
  deleteChannel: 'Delete channel',
  /* Asked first, then offered back. */
  deleteChannelAsk: (room: string) => `Delete #${room} for everyone? Its messages go with it. You can undo this right after.`,
  keep: 'Cancel',
  channelDeleted: (room: string) => `Deleted #${room}`,
  allNew: 'All new messages',
  allNewSaid: 'Every new message adds to the unread count.',
  mentionsOnly: 'Mentions only',
  mentionsOnlySaid: 'Notified only when someone mentions you. Other messages show a grey count.',
  /* Muted for a while. As
     Slack says it: *Mute*, *For 1 hour*, *Until tomorrow*; in French
     *Mettre en sourdine*, *Pendant 1 heure*, *Jusqu’à demain*. */
  mute: 'Mute',
  muteSaid: 'A grey count, no notifications.',
  forAnHour: 'For 1 hour',
  untilTomorrow: 'Until tomorrow',
  untilMonday: 'Until Monday',
  untilBackOn: 'Until I turn it back on',
  muted: 'Muted',
  /* "Muted until 9:00", "Muted until tomorrow at 9:00", "Muted until Mon at 9:00". */
  mutedUntil: (when: string) => `Muted until ${when}`,
  tomorrowAt: (time: string) => `tomorrow at ${time}`,
  dayAt: (day: string, time: string) => `${day} at ${time}`,
  turnBackOn: 'Turn back on',
  notificationsFor: (room: string) => `Notifications for ${room}`,
  notifyMeAbout: 'Notify me about',
  /** A room's incoming webhooks. */
  hooks: 'Incoming webhooks',
  hooksSaid: (room: string) => `Other tools can post to ${room} with the same JSON as a Slack incoming webhook.`,
  noHooks: 'No webhooks yet.',
  hookName: 'Name, e.g. Deploys',
  addHook: 'Add webhook',
  copyNow: 'Copy this URL now. You won’t see it again.',
  copy: 'Copy',
  copied: 'Copied',
  /** Who answers for it — whoever added it, or last gave it a new URL. */
  hookBy: (who: string, turned: boolean, last: string | null) =>
    `${turned ? 'New URL by' : 'Added by'} ${who} · ${last ? `Last posted ${last}` : 'Never posted'}`,
  /** Its maker's account changed hands. */
  hookStopped: 'Stopped. Get a new URL to start it again.',
  newUrl: 'New URL',
  newUrlSure: 'The old URL stops working. New URL?',
  remove: 'Remove',
  removeSure: 'Remove this webhook?',
  done: 'Done',
  /* A webhook that creates tasks — made in
     the project's settings since; a room's window says where. */
  tasksInSettings: 'Webhooks that create tasks are in the project’s settings.',
  openSettings: 'Open settings',
  hookSource: 'Sent by',
  sourceOther: 'Other (JSON)',
  hookList: 'List',
  /** A list and the agent that takes its new tasks. */
  listTakenBy: (list: string, agent: string) => `${list} · ${agent}`,
  createsIn: (list: string) => `Creates tasks in ${list}`,
  listGone: 'Its list was removed',
  listFinishes: (list: string) => `${list} now completes tasks, so nothing is created`,
  waitingSentry: 'Waiting for Sentry’s client secret',
  waitingVercel: 'Waiting for Vercel’s secret',
  secretSentry: 'Client secret from Sentry',
  secretVercel: 'Secret from Vercel',
  secretOther: 'Signing secret, 16 characters or more',
  addSecret: 'Add secret',
  replaceSecret: 'Replace secret',
  signOther: 'Add signing secret',
  saveSecret: 'Save',
  secretRefused: 'Couldn’t save. Paste the whole secret and try again.',
  githubSecret: 'Secret for GitHub. Copy it now. You won’t see it again.',
  /** Where to paste the URL in the tool that sends to it. */
  stepsSentry:
    'In Sentry, go to Settings → Developer Settings → Custom Integrations and create an internal integration. Paste the URL as the Webhook URL, turn on Alert Rule Action, check issue under Webhooks, and save. Then paste its client secret here.',
  stepsVercel:
    'In Vercel, go to your team’s Settings → Webhooks and create a webhook. Choose the Deployment Error event and your projects, paste the URL as the endpoint, and create it. Then paste the secret Vercel shows here.',
  stepsGithub:
    'In GitHub, go to the repository’s Settings → Webhooks → Add webhook. Paste the URL as the Payload URL, choose application/json, paste the secret above, select Workflow runs under individual events, and add it.',
  stepsOther:
    'Send a POST with JSON: title, and if you like text, url, log, fingerprint and id. Posts with the same fingerprint add to one task instead of creating new ones, and a post with an id already sent is ignored. To sign posts, add a signing secret and send X-Tuff-Signature: sha256= followed by the HMAC-SHA256 of the body in hex. Once a secret is added, unsigned posts are refused.',
})
