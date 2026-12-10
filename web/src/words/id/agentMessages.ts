import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'Tambahkan ke pekerjaan saat ini',
  nowHint: (name: string) => `${name} membacanya di antara langkah`,
  next: 'Run berikutnya',
  nextHint: (name: string) => `${name} membacanya saat run ini selesai`,
  restart: 'Mulai ulang',
  restartHint: 'Menghentikan run ini dan memulai lagi dengan pesan Anda',
  notSent: (name: string) => `Tidak dikirim ke ${name}`,
  notSentHint: 'Hanya komentar. Tidak sampai ke agen kecuali Anda menyebutnya.',
  how: (name: string) => `Cara ${name} menerimanya`,
  waitingFor: (name: string) => `Menunggu run berikutnya dari ${name}`,
  sentWhenContinues: 'Dikirim saat dilanjutkan',
  edit: 'Edit',
  remove: 'Hapus',
  couldntRemove: 'Tidak dapat menghapusnya. Coba lagi.',
  sent: (name: string) => `Dikirim ke ${name}`,
  waits: (name: string) => `Menunggu run berikutnya dari ${name}`,
  restarting: (name: string) => `${name} akan mulai ulang dengan pesan ini`,
  got: (name: string) => `${name} sudah menerimanya`,
  removed: (name: string) => `Dihapus dari antrean ${name}`,
}
