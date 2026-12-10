import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Boş kanallar',
  nobody: 'Bu kanalda kimse yok',
  open: 'Projeye aç',
  remove: 'Sil',
  reveals: (project: string) => `${project} projesindeki herkes bu kanalın mesajlarını ve dosyalarını görecek.`,
  cancel: 'İptal',
  failed: 'Kanal değiştirilemedi. Tekrar deneyin.',
}
