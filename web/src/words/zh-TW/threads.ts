import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: '討論串',
  unfollow: '取消追蹤討論串',
  unfollowed: '已取消追蹤這個討論串',
  fresh: (n: number) => `${n} 則新回覆`,
  more: (n: number) => `還有 ${n} 則回覆`,
  newReplies: '新回覆',
  empty: '還沒有討論串',
  emptyAbout: '你發起、回覆過或提及你的討論串會顯示在這裡。',
}
