import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'त्वरित कार्य',
  on: (handle: string) => `त्वरित कार्य · ${handle}`,
  mine: 'आपके',
  projects: 'प्रोजेक्ट के',
  none: 'वह अनुरोध सहेजें जो आप अक्सर भेजते हैं, जैसे “इसे जाँचो” या “टेस्ट लिखो”।',
  add: 'नया त्वरित कार्य',
  edit: (name: string) => `${name} बदलें`,
  name: 'नाम',
  text: 'क्या कहना है',
  agent: 'एजेंट',
  noAgent: 'कोई एजेंट नहीं',
  shared: 'प्रोजेक्ट के सभी लोगों के लिए',
  send: 'टिप्पणी के रूप में भेजें',
  sent: 'भेजा गया',
  agentGone: 'इसका एजेंट इस प्रोजेक्ट में नहीं है।',
  tooMany: 'आप 20 तक रख सकते हैं। पहले एक हटाएँ।',
  failed: 'नहीं हो पाया। फिर कोशिश करें।',
}
