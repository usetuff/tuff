import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Շղթաներ',
  unfollow: 'Չհետևել շղթային',
  unfollowed: 'Դուք այլևս չեք հետևում այս շղթային',
  fresh: (n: number) => `${n} նոր`,
  more: (n: number) => `Եվս ${n} պատասխան`,
  newReplies: 'Նոր պատասխաններ',
  empty: 'Դեռ շղթաներ չկան',
  emptyAbout: 'Այստեղ կլինեն այն շղթաները, որոնք դուք սկսել եք, որոնցում պատասխանել եք կամ որոնցում ձեզ հիշատակել են։',
}
