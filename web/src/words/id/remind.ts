import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: 'Pengingat',
  remindMe: 'Ingatkan saya',
  reminderSet: (when: string) => `Pengingat: ${when}`,
  noReminder: 'Belum ada pengingat',
  remindMeAbout: (title: string) => `Ingatkan saya tentang ${title}`,
  laterToday: 'Nanti hari ini',
  tomorrow: 'Besok',
  nextWeek: 'Minggu depan',
  pick: 'Pilih tanggal dan waktu',
  date: 'Tanggal',
  time: 'Waktu',
  set: 'Setel pengingat',
  remove: 'Hapus pengingat',
  today: 'Hari ini',
  dayAt: (day: string, time: string) => `${day}, ${time}`,
  past: 'Waktu itu sudah lewat.',
  couldNotSet: 'Tidak dapat menyetel pengingat. Coba lagi.',
}
