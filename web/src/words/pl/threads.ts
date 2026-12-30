import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Wątki',
  unfollow: 'Przestań obserwować wątek',
  unfollowed: 'Nie obserwujesz już tego wątku',
  fresh: (n: number) => `${count(n)} ${plural(n, { one: 'nowa', few: 'nowe', many: 'nowych', other: 'nowej' })}`,
  more: (n: number) => `Jeszcze ${count(n)} ${plural(n, { one: 'odpowiedź', few: 'odpowiedzi', many: 'odpowiedzi', other: 'odpowiedzi' })}`,
  newReplies: 'Nowe odpowiedzi',
  empty: 'Nie ma jeszcze wątków',
  emptyAbout: 'Tu pojawią się wątki, które zaczniesz, w których odpowiesz lub w których ktoś o Tobie wspomni.',
}
