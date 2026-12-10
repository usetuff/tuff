import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'Tidak ada ruang kerja',
  body: 'Anda belum bergabung ke ruang kerja mana pun.',
  create: 'Buat ruang kerja',
  cantCreate: 'Minta seseorang mengundang Anda ke ruang kerjanya.',
  invited: 'Undangan',
  join: 'Gabung',
  fromEmail: (host: string) => `Gunakan tautan di email · ${host}`,
  joining: 'Bergabung…',
  couldntJoin: 'Tidak dapat bergabung. Coba lagi.',
  signedInAs: (email: string) => `Masuk sebagai ${email}`,
  signOut: 'Keluar',
  deleteAccount: 'Hapus akun',
}
