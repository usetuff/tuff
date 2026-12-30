import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Tópicos',
  unfollow: 'Deixar de seguir o tópico',
  unfollowed: 'Você deixou de seguir o tópico',
  fresh: (n: number) => (one(n) ? `${n} nova` : `${n} novas`),
  more: (n: number) => (one(n) ? `Mais ${n} resposta` : `Mais ${n} respostas`),
  newReplies: 'Novas respostas',
  empty: 'Ainda não há tópicos',
  emptyAbout: 'Os tópicos que você iniciar, em que responder ou em que for mencionado aparecem aqui.',
}
