import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Гілки',
  unfollow: 'Не стежити за гілкою',
  unfollowed: 'Ви більше не стежите за гілкою',
  fresh: (n: number) => `${count(n)} ${plural(n, { one: 'нова', few: 'нові', many: 'нових', other: 'нової' })}`,
  more: (n: number) => `Ще ${count(n)} ${plural(n, { one: 'відповідь', few: 'відповіді', many: 'відповідей', other: 'відповіді' })}`,
  newReplies: 'Нові відповіді',
  empty: 'Гілок поки немає',
  emptyAbout: 'Тут будуть гілки, які ви почали, у яких відповіли або де вас згадали.',
}
