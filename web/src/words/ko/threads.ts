import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: '스레드',
  unfollow: '스레드 팔로우 취소',
  unfollowed: '스레드 팔로우를 취소했어요',
  fresh: (n: number) => `새 답글 ${n}개`,
  more: (n: number) => `답글 ${n}개 더 보기`,
  newReplies: '새 답글',
  empty: '아직 스레드가 없어요',
  emptyAbout: '내가 시작했거나 답글을 남겼거나 멘션된 스레드가 여기에 표시돼요.',
}
