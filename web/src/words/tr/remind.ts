import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Hatırlatıcı',
  remindMe: 'Bana hatırlat',
  reminderSet: (when: string) => `Hatırlatıcı: ${when}`,
  noReminder: 'Hatırlatıcı yok',
  remindMeAbout: (title: string) => `Bana hatırlat: ${title}`,
  laterToday: 'Bugün daha sonra',
  tomorrow: 'Yarın',
  nextWeek: 'Gelecek hafta',
  pick: 'Tarih ve saat seçin',
  date: 'Tarih',
  time: 'Saat',
  set: 'Hatırlatıcı kur',
  remove: 'Hatırlatıcıyı kaldır',
  today: 'Bugün',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Bu saat geçti.',
  couldNotSet: 'Hatırlatıcı kurulamadı. Tekrar deneyin.',
}
