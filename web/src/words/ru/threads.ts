import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Ветки',
  unfollow: 'Не следить за веткой',
  unfollowed: 'Вы больше не следите за веткой',
  fresh: (n: number) => `${count(n)} ${plural(n, { one: 'новый', few: 'новых', many: 'новых', other: 'нового' })}`,
  more: (n: number) => `Ещё ${count(n)} ${plural(n, { one: 'ответ', few: 'ответа', many: 'ответов', other: 'ответа' })}`,
  newReplies: 'Новые ответы',
  empty: 'Веток пока нет',
  emptyAbout: 'Здесь будут ветки, которые вы начали, в которых ответили или где вас упомянули.',
}
