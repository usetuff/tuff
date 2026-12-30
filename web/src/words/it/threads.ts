import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Thread',
  unfollow: 'Non seguire più il thread',
  unfollowed: 'Non segui più questo thread',
  fresh: (n: number) => (one(n) ? `${n} nuova` : `${n} nuove`),
  more: (n: number) => (one(n) ? `${n} altra risposta` : `${n} altre risposte`),
  newReplies: 'Nuove risposte',
  empty: 'Ancora nessun thread',
  emptyAbout: 'Qui trovi i thread che avvii, in cui rispondi o in cui ti menzionano.',
}
