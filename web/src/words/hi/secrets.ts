import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'यह एक कुंजी जैसा लगता है। एजेंट और प्रोजेक्ट के सभी लोग इसे देखेंगे।',
  inRoom: 'यह एक कुंजी जैसा लगता है। एजेंट और इस चैट के सभी लोग इसे देखेंगे।',
  removeIt: 'हटाएं',
  sendAnyway: 'फिर भी भेजें',
  keepIt: 'रहने दें',
}
