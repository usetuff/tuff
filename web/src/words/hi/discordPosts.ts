import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'वेबहुक का पता',
  where: 'Discord में चैनल की सेटिंग खोलें, फिर Integrations → Webhooks में जाकर वेबहुक का पता कॉपी करें।',
  willPost:
    'इस प्रोजेक्ट के नए टास्क, पूरे हुए टास्क, टिप्पणियां और घोषणाएं उस चैनल में पोस्ट होंगी। चैनल का कोई भी व्यक्ति इन्हें पढ़ सकता है, भले ही वह Tuff पर न हो।',
  post: 'Discord में पोस्ट करें',
  posting: (name: string, who: string) => `वेबहुक “${name}” से पोस्ट हो रहा है, ${who} ने चुना।`,
  stopped: 'रुक गया: Tuff अब इस चैनल में पोस्ट नहीं कर सकता। फिर से वेबहुक का पता चिपकाएं।',
  stop: 'पोस्ट करना बंद करें',
  noChannel: 'कोई चैनल नहीं',
  ownerSets: 'वर्कस्पेस का मालिक इसे सेट कर सकता है।',
}
