import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Hilos',
  unfollow: 'Dejar de seguir el hilo',
  unfollowed: 'Has dejado de seguir el hilo',
  fresh: (n: number) => (one(n) ? `${n} nueva` : `${n} nuevas`),
  more: (n: number) => (one(n) ? `${n} respuesta más` : `${n} respuestas más`),
  newReplies: 'Nuevas respuestas',
  empty: 'Aún no hay hilos',
  emptyAbout: 'Aquí verás los hilos que inicies, en los que respondas o en los que te mencionen.',
}
