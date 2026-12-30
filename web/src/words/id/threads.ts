import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Utas',
  unfollow: 'Berhenti mengikuti utas',
  unfollowed: 'Anda berhenti mengikuti utas ini',
  fresh: (n: number) => `${n} baru`,
  more: (n: number) => `${n} balasan lainnya`,
  newReplies: 'Balasan baru',
  empty: 'Belum ada utas',
  emptyAbout: 'Utas yang Anda mulai, balas, atau yang menyebut Anda akan muncul di sini.',
}
