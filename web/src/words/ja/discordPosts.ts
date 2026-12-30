import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Webhookのアドレス',
  where: 'Discordでチャンネルの設定を開き、「連携サービス」→「ウェブフック」でアドレスをコピーしてください。',
  willPost:
    'このプロジェクトの新しいタスク、完了したタスク、コメント、お知らせがそのチャンネルに投稿されます。Tuffを使っていなくても、チャンネルの全員が読めます。',
  post: 'Discordに投稿',
  posting: (name: string, who: string) => `Webhook「${name}」で投稿中（設定：${who}）。`,
  stopped: '停止中：Tuffはこのチャンネルに投稿できなくなりました。もう一度Webhookのアドレスを貼り付けてください。',
  stop: '投稿を停止',
  noChannel: 'チャンネルなし',
  ownerSets: 'ワークスペースのオーナーが設定できます。',
}
