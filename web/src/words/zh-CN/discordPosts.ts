import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Webhook 地址',
  where: '在 Discord 中打开频道设置，进入“整合”→“Webhook”，然后复制 Webhook 地址。',
  willPost: '此项目的新任务、已完成的任务、评论和公告会发布到该频道。频道中的任何人都能看到，即使他们不在 Tuff 中。',
  post: '发布到 Discord',
  posting: (name: string, who: string) => `正在通过 Webhook“${name}”发布，由 ${who} 设置。`,
  stopped: '已停止：Tuff 无法再发布到此频道。请重新粘贴 Webhook 地址。',
  stop: '停止发布',
  noChannel: '无频道',
  ownerSets: '工作区所有者可以设置。',
}
