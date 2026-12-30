import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: 'Aplikasi lain',
  ntfyAbout: 'Terima notifikasi Anda di aplikasi ntfy, lewat ntfy.sh atau server Anda sendiri.',
  discordAbout: 'Terima notifikasi Anda di saluran Discord milik Anda.',
  setUp: 'Siapkan',
  topicAddress: 'Alamat topik',
  topicWhere:
    'Berlanggananlah ke sebuah topik di aplikasi ntfy dan tempel alamatnya di sini. Pilih nama yang sulit ditebak: siapa pun yang tahu namanya bisa membaca notifikasi Anda.',
  token: 'Token akses, jika topiknya memerlukan',
  sharedLimit:
    'ntfy.sh membatasi jumlah pesan yang bisa dikirim Tuff, dan semua orang di sini berbagi batas itu. Dengan token dari akun ntfy.sh berbayar, Anda punya batas sendiri.',
  willSend:
    'Anda akan menerima notifikasi yang sama seperti di perangkat Anda: judul dan satu baris tentang apa yang terjadi. Jam tenang berlaku.',
  channelSees: 'Siapa pun di saluran itu bisa membacanya.',
  sendingTo: (where: string) => `Mengirim ke ${where}`,
  lastSent: (when: string) => `terakhir dikirim ${when}`,
  nothingYet: 'belum ada yang dikirim',
  test: 'Kirim tes',
  testSent: 'Tes terkirim. Periksa apakah sudah sampai.',
  failed: 'Tidak dapat menyimpan. Periksa koneksi Anda dan coba lagi.',
  errUnreachable: 'Server tidak merespons.',
  errPrivate: 'Server itu ada di jaringan pribadi, dan Tuff tidak bisa mengirim ke sana.',
  errNotNtfy: 'Server itu tidak merespons seperti ntfy. Periksa alamatnya.',
  errBusy: 'Layanan menerima terlalu banyak pesan.',
  errMessage: 'Layanan tidak menerima notifikasi terakhir.',
  errOther: 'Notifikasi terakhir tidak sampai.',
  trying: 'Tuff akan mencoba lagi.',
  endRefused: 'Berhenti: ntfy menolak topik atau tokennya. Siapkan lagi.',
  endGone: 'Berhenti: webhook itu sudah tidak ada. Siapkan lagi.',
  endUnreachable: 'Berhenti: tidak ada yang sampai selama tiga hari. Siapkan lagi.',
  endSignedOut: 'Dinonaktifkan saat perangkat Anda dikeluarkan. Siapkan lagi.',
  endOther: 'Berhenti. Siapkan lagi.',
  alsoStops: 'Keluar dari perangkat lain juga menghentikan pengiriman notifikasi Anda ke ntfy dan Discord.',
}
