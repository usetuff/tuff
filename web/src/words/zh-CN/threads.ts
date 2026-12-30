import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: '话题',
  unfollow: '取消关注话题',
  unfollowed: '已取消关注此话题',
  fresh: (n: number) => `${n} 条新回复`,
  more: (n: number) => `还有 ${n} 条回复`,
  newReplies: '新回复',
  empty: '还没有话题',
  emptyAbout: '你发起的、回复过的或提到你的话题会显示在这里。',
}
