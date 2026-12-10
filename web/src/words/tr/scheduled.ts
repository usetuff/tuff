import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Mesajı zamanla',
  later: 'Sonrası için zamanla',
  tomorrowAt: (time: string) => `Yarın saat ${time}`,
  mondayAt: (time: string) => `Pazartesi saat ${time}`,
  custom: 'Özel saat',
  set: 'Zamanla',
  heading: 'Zamanlanmış',
  sends: (when: string) => `Gönderilecek: ${when}`,
  sendNow: 'Şimdi gönder',
  edit: 'Düzenle',
  reschedule: 'Saati değiştir',
  remove: 'Sil',
  seeAll: (n: number) => `Tümünü gör (${count(n)})`,
  notSent: 'Gönderilmedi',
  roomLost: 'Bu sohbete mesaj gönderemezsiniz.',
  threadLost: 'Yanıtladığı mesaj silindi.',
  failed: 'Gönderilemedi.',
  goneRoom: 'Artık içinde olmadığınız bir sohbet',
  inThread: 'İleti dizisinde yanıt',
  past: 'Bu saat geçti.',
  couldNot: 'Mesaj zamanlanamadı. Tekrar deneyin.',
  couldNotSend: 'Mesaj gönderilemedi. Tekrar deneyin.',
}
