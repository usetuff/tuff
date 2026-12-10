import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `Tentang ${name}`,
  openTheirPage: 'Buka halamannya di Orang & agen',
  couldNotLoad: 'Tidak dapat memuat profil ini.',
  removed: 'Tidak lagi di ruang kerja ini',
  removedSays: 'Pesan dan tugasnya tetap di tempatnya. Orang ini tidak dapat masuk ke ruang kerja ini.',
  localTime: (clock: string) => `${clock} waktu setempat`,
  message: 'Kirim pesan',
  projectsYouShare: 'Proyek bersama',
  nOpen: (n: number) => `${n} terbuka`,
  nOverdue: (n: number) => `${n} terlambat`,
  nDone: (n: number) => `${n} selesai dalam 30 hari`,
  assignedTo: (self: boolean, name: string, n: number) => `Ditugaskan kepada ${self ? 'Anda' : name} · ${n} terbuka`,
}
