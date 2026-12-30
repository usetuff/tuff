import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'Fils de discussion',
  unfollow: 'Ne plus suivre le fil',
  unfollowed: 'Vous ne suivez plus ce fil',
  fresh: (n: number) => (one(n) ? `${n} nouvelle` : `${n} nouvelles`),
  more: (n: number) => (one(n) ? `${n} autre réponse` : `${n} autres réponses`),
  newReplies: 'Nouvelles réponses',
  empty: 'Aucun fil de discussion pour l’instant',
  emptyAbout: 'Les fils que vous lancez, où vous répondez ou où l’on vous mentionne s’affichent ici.',
}
