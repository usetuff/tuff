import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'İleti dizileri',
  unfollow: 'İleti dizisini takipten çık',
  unfollowed: 'Bu ileti dizisini artık takip etmiyorsunuz',
  fresh: (n: number) => `${count(n)} yeni`,
  more: (n: number) => `${count(n)} yanıt daha`,
  newReplies: 'Yeni yanıtlar',
  empty: 'Henüz ileti dizisi yok',
  emptyAbout: 'Başlattığınız, yanıtladığınız veya sizden bahsedilen ileti dizileri burada görünür.',
}
