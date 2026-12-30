import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Webhook 位址',
  where: '在 Discord 中開啟頻道設定，進入「整合」→「Webhook」，然後複製 Webhook 位址。',
  willPost: '這個專案中的新任務、已完成的任務、留言和公告都會發布到該頻道。頻道中的任何人都能閱讀，即使對方不在 Tuff 中。',
  post: '發布到 Discord',
  posting: (name: string, who: string) => `正在透過 Webhook「${name}」發布，由 ${who} 設定。`,
  stopped: '已停止：Tuff 無法再發布到這個頻道。請重新貼上 Webhook 位址。',
  stop: '停止發布',
  noChannel: '無頻道',
  ownerSets: '工作區擁有者可以設定。',
}
