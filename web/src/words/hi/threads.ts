import type * as en from '../threads.js'
import type { Words } from '../../data/words.js'

export const THREADS: Words<typeof en.THREADS> = {
  head: 'थ्रेड',
  unfollow: 'थ्रेड फ़ॉलो करना बंद करें',
  unfollowed: 'आप अब यह थ्रेड फ़ॉलो नहीं कर रहे हैं',
  fresh: (n: number) => `${n} नए`,
  more: (n: number) => `${n} और जवाब`,
  newReplies: 'नए जवाब',
  empty: 'अभी कोई थ्रेड नहीं है',
  emptyAbout: 'जो थ्रेड आप शुरू करते हैं, जिनमें जवाब देते हैं या जिनमें आपका ज़िक्र होता है, वे यहां दिखेंगे।',
}
