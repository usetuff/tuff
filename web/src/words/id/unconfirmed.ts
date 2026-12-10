import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: 'Periksa ruang kerja Anda',
  body: 'Akun Anda bergabung ke ruang kerja ini sebelum Anda mengonfirmasi email. Jika itu bukan Anda, orang lain telah memakai akun Anda di sana, dan yang mereka posting muncul dengan nama Anda.',
  hint: 'Gabung ke yang Anda kenal. Keluar dari yang lain.',
  join: 'Gabung',
  leave: 'Keluar',
  owner: 'Anda pemilik ruang kerja ini.',
  couldntSave: 'Tidak dapat menyimpan. Coba lagi.',
}
