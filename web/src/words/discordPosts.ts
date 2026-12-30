import { say } from '../data/words.js'

/** Discord, in a project's settings — `ui/Discord.tsx`. */
export const DISCORD_POSTS = say('discordPosts', 'DISCORD_POSTS', {
  head: 'Discord',
  address: 'Webhook address',
  where: 'In Discord, open the channel’s settings, then Integrations → Webhooks, and copy the webhook’s address.',
  willPost:
    'New tasks, finished tasks, comments and announcements in this project will be posted in that channel. Anyone in it can read them, even if they aren’t in Tuff.',
  post: 'Post to Discord',
  posting: (name: string, who: string) => `Posting through the webhook “${name}”, set by ${who}.`,
  stopped: 'Stopped: Tuff can’t post in this channel any more. Paste a webhook’s address again.',
  stop: 'Stop posting',
  noChannel: 'No channel',
  ownerSets: 'The workspace owner can set this up.',
})
