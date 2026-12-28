import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'Agen dihentikan.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'Aktifkan agen',
  stopAll: 'Hentikan semua agen',
  stopAllEllipsis: 'Hentikan semua agen…',
  stopHint: 'Menghentikan semua agen di ruang kerja ini sekaligus.',
  stoppedHead: 'Agen dihentikan',
  stoppedHint: 'Tidak ada agen yang bekerja sampai Anda mengaktifkannya lagi.',
  ask: 'Hentikan semua agen?',
  going: 'Pekerjaan yang sedang berjalan dihentikan. Pekerjaan itu tidak dimulai lagi dengan sendirinya.',
  nothingNew: 'Tidak ada yang baru dimulai. Pekerjaan untuk agen menunggu sampai Anda mengaktifkannya.',
  schedules: 'Jadwal menunggu. Run yang terlewat selama itu dilewati.',
  reading: 'Agen, koneksi MCP, dan token API dapat membaca, tetapi tidak dapat mengubah apa pun.',
  deleted: 'Tidak ada yang dihapus.',
  stopping: 'Menghentikan…',
  couldntStop: 'Tidak dapat menghentikan agen. Coba lagi.',
  couldntTurnOn: 'Tidak dapat mengaktifkan agen. Coba lagi.',
}
