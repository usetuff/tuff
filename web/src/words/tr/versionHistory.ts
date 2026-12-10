import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'Sürüm geçmişi',
  current: 'Geçerli sürüm',
  earliest: 'Kaydedilen ilk sürüm',
  restoredFrom: (n: number) => `Geri yüklenen sürüm: ${n}`,
  restore: 'Bu sürümü geri yükle',
  restoring: 'Geri yükleniyor…',
  restored: 'Sürüm geri yüklendi',
  couldNotRestore: 'Bu sürüm geri yüklenemedi. Tekrar deneyin.',
  couldNotLoad: 'Sürüm geçmişi yüklenemedi. Tekrar deneyin.',
  empty: 'Henüz önceki sürüm yok. Belge düzenlendikçe sürümler kaydedilir.',
  emptyBody: 'Bu sürüm boş.',
}
