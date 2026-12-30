import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'पिछला',
  next: 'अगला',
  markUp: 'इस पर बनाएँ',
  arrow: 'तीर',
  box: 'बॉक्स',
  pen: 'पेन',
  addToReply: 'अपने जवाब में जोड़ें',
  markFailed: 'तस्वीर तैयार नहीं हो सकी। फिर कोशिश करें।',
  gone: (name: string) => `${name} — अब उपलब्ध नहीं है`,
  privatePicture: 'इमेज उपलब्ध नहीं है',
  offline: (name: string) => `${name} — ऑफ़लाइन उपलब्ध नहीं है`,
  downloadName: (name: string) => `${name} डाउनलोड करें`,
  download: 'डाउनलोड करें',
  file: 'फ़ाइल',
  couldNotShow: 'दिखाया नहीं जा सका।',
  attachments: (n: number) => `${n} अटैचमेंट`,
  downloadAll: 'सभी डाउनलोड करें',
  open: 'खोलें',
}
