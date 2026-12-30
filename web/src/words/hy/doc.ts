import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Նախորդը',
  next: 'Հաջորդը',
  markUp: 'Նկարել',
  arrow: 'Սլաք',
  box: 'Շրջանակ',
  pen: 'Գրիչ',
  addToReply: 'Ավելացնել պատասխանին',
  markFailed: 'Չհաջողվեց պատրաստել նկարը։ Փորձեք նորից։',
  gone: (name: string) => `${name} — այլևս հասանելի չէ`,
  privatePicture: 'Պատկերը հասանելի չէ',
  offline: (name: string) => `${name} — հասանելի չէ անցանց`,
  downloadName: (name: string) => `Ներբեռնել՝ ${name}`,
  download: 'Ներբեռնել',
  file: 'Ֆայլ',
  couldNotShow: 'Չհաջողվեց ցուցադրել։',
  attachments: (n: number) => `${n} կցված ֆայլ`,
  downloadAll: 'Ներբեռնել բոլորը',
  open: 'Բացել',
}
