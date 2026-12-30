import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'スレッド',
  unfollow: 'スレッドのフォローを解除',
  unfollowed: 'スレッドのフォローを解除しました',
  fresh: (n: number) => `新着${n}件`,
  more: (n: number) => `ほか${n}件の返信`,
  newReplies: '新しい返信',
  empty: 'スレッドはまだありません',
  emptyAbout: '自分が始めたスレッド、返信したスレッド、メンションされたスレッドがここに表示されます。',
}
