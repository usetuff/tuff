import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Trello pano dışa aktarımı',
  where: 'Trello’da panonun menüsünü açın → Paylaş → JSON olarak dışa aktar, ardından dosyayı burada seçin. Dosya bu tarayıcıda okunur.',
  choose: 'Dosya seç',
  reading: 'Okunuyor…',
  notBoard: 'Bu bir Trello pano dışa aktarımı değil.',
  tooBig: 'Bu dosya 200 MB’tan büyük.',
  tooMany: 'Bu panoda 20.000’den fazla kart var.',
  board: (cards: number, comments: number) => `${count(cards)} kart, ${count(comments)} yorum`,
  archived: 'Arşivlenmiş kartları da getir',
  archivedHint: (n: number) => `Arşivlenmiş ${count(n)} kart, Archived adlı bir listeye gider.`,
  loses: 'Yüklenen dosyalar, karta giden bir bağlantıyla adlandırılır. Trello’nun son 1.000 işleminden eski yorumlar Trello’da kalır.',
  hint: 'Pano; listeleri, kartları ve onların numaraları, etiketleri, tarihleri, kontrol listeleri ve yorumlarıyla bir proje olur.',
  sending: (n: number, of: number) => `İçe aktarılıyor… ${count(n)} / ${count(of)}`,
  keepOpen: 'Bitene kadar bu sayfayı açık tutun.',
}
