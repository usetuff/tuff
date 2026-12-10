import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Jadwalkan pesan',
  later: 'Jadwalkan untuk nanti',
  tomorrowAt: (time: string) => `Besok pukul ${time}`,
  mondayAt: (time: string) => `Senin pukul ${time}`,
  custom: 'Waktu kustom',
  set: 'Jadwalkan',
  heading: 'Terjadwal',
  sends: (when: string) => `Dikirim ${when}`,
  sendNow: 'Kirim sekarang',
  edit: 'Edit',
  reschedule: 'Ubah waktu',
  remove: 'Hapus',
  seeAll: (n: number) => `Lihat semua (${n})`,
  notSent: 'Tidak terkirim',
  roomLost: 'Anda tidak dapat mengirim pesan di ruang itu.',
  threadLost: 'Pesan yang dibalasnya sudah dihapus.',
  failed: 'Pesan tidak dapat dikirim.',
  goneRoom: 'Obrolan yang tidak lagi Anda ikuti',
  inThread: 'Balasan di utas',
  past: 'Waktu itu sudah lewat.',
  couldNot: 'Tidak dapat menjadwalkan pesan. Coba lagi.',
  couldNotSend: 'Tidak dapat mengirim pesan. Coba lagi.',
}
