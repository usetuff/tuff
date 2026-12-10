import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `${name} hakkında`,
  openTheirPage: 'Sayfasını Kişiler ve ajanlar bölümünde aç',
  couldNotLoad: 'Bu profil yüklenemedi.',
  removed: 'Artık bu çalışma alanında değil',
  removedSays: 'Mesajları ve görevleri olduğu yerde kalır. Bu çalışma alanına giriş yapamaz.',
  localTime: (clock: string) => `Yerel saat ${clock}`,
  message: 'Mesaj gönder',
  projectsYouShare: 'Ortak projeler',
  nOpen: (n: number) => `${count(n)} açık`,
  nOverdue: (n: number) => `${count(n)} gecikmiş`,
  nDone: (n: number) => `Son 30 günde ${count(n)} tamamlandı`,
  assignedTo: (self: boolean, name: string, n: number) => `${self ? 'Size atanan' : `Atanan kişi: ${name}`} · ${count(n)} açık`,
}
