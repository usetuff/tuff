import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Aksi cepat',
  on: (handle: string) => `Aksi cepat · ${handle}`,
  mine: 'Milik Anda',
  projects: 'Milik proyek',
  none: 'Simpan permintaan yang sering Anda kirim, seperti “Tinjau ini” atau “Tulis tesnya”.',
  add: 'Aksi cepat baru',
  edit: (name: string) => `Edit ${name}`,
  name: 'Nama',
  text: 'Apa yang diminta',
  agent: 'Agen',
  noAgent: 'Tanpa agen',
  shared: 'Untuk semua orang di proyek',
  send: 'Kirim sebagai komentar',
  sent: 'Terkirim',
  agentGone: 'Agennya tidak ada di proyek ini.',
  tooMany: 'Anda bisa menyimpan hingga 20. Hapus satu dulu.',
  failed: 'Tidak berhasil. Coba lagi.',
}
