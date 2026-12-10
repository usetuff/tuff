import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Önceki',
  next: 'Sonraki',
  gone: (name: string) => `${name} — artık kullanılamıyor`,
  privatePicture: 'Görsel kullanılamıyor',
  offline: (name: string) => `${name} — çevrimdışı kullanılamıyor`,
  downloadName: (name: string) => `İndir: ${name}`,
  download: 'İndir',
  file: 'Dosya',
  couldNotShow: 'Bu gösterilemedi.',
  attachments: (n: number) => `${count(n)} ek`,
  downloadAll: 'Tümünü indir',
  open: 'Aç',
}
