import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'फ़ॉरवर्ड करें',
  head: 'मैसेज फ़ॉरवर्ड करें',
  find: 'चैनल या व्यक्ति',
  channels: 'चैनल',
  people: 'लोग',
  nothing: 'इस नाम से कुछ नहीं मिला।',
  note: 'नोट जोड़ें',
  closed: 'यह मैसेज एक निजी बातचीत से है।',
  oneWillRead: (who: string) => `${who} यह मैसेज पढ़ सकेंगे और इसकी फ़ाइलें खोल सकेंगे।`,
  oneWillReadOnly: (who: string) => `${who} यह मैसेज पढ़ सकेंगे।`,
  everyoneWillRead: (where: string) => `${where} में मौजूद सभी लोग यह मैसेज पढ़ सकेंगे और इसकी फ़ाइलें खोल सकेंगे।`,
  everyoneWillReadOnly: (where: string) => `${where} में मौजूद सभी लोग यह मैसेज पढ़ सकेंगे।`,
  sent: (where: string) => `${where} को फ़ॉरवर्ड किया गया`,
  forwarded: 'फ़ॉरवर्ड किया गया',
  from: (where: string) => `${where} से`,
  fromDirect: 'एक डायरेक्ट मैसेज से',
  full: 'इस वर्कस्पेस में स्टोरेज खत्म हो गया है, इसलिए फ़ाइलें नहीं भेजी जा सकतीं।',
  failed: 'मैसेज फ़ॉरवर्ड नहीं हो सका। फिर से कोशिश करें।',
}
