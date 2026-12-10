import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Önizleme için çok büyük. Açmak için indirin.',
  failed: 'Bu dosya önizlenemiyor. Açmak için indirin.',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `İlk ${count(shown)} satır` : `Toplam ${count(total)} satırın ilk ${count(shown)} satırı`,
  firstColumns: (shown: number, total: number) => `toplam ${count(total)} sütunun ilk ${count(shown)} sütunu`,
  rows: (total: number) => `${count(total)} satır`,
  emptySheet: 'Bu sayfa boş.',
  sheets: 'Sayfalar',
  picturesLeftOut: 'Bazı görseller burada gösterilmiyor. Görmek için dosyayı indirin.',
  emptyFile: 'Bu dosya boş.',
}
