import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Süre kaydını aç',
  back: 'Ayarlar',
  title: 'Süre kaydı',
  when: 'Tarihler',
  thisWeek: 'Bu hafta',
  lastWeek: 'Geçen hafta',
  thisMonth: 'Bu ay',
  lastMonth: 'Geçen ay',
  custom: 'Özel',
  from: 'Başlangıç',
  to: 'Bitiş',
  total: 'Toplam',
  people: 'Kişiler',
  everyone: 'Herkes',
  noTask: 'Görev yok',
  deletedTask: 'Silinmiş görev',
  someone: 'Biri',
  nothing: 'Bu tarihlerde süre kaydedilmedi.',
  nothingTheirs: (name: string) => `${name} bu tarihlerde süre kaydetmedi.`,
  more: 'Daha fazla göster',
  couldNotLoad: 'Süre kaydı yüklenemedi. Tekrar deneyin.',
  onlyTheirs: (name: string) => `Yalnızca şu kişinin süresini göster: ${name}`,
}
