import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Setiap proyek dibawa beserta item kerjanya dan nomor, status, label, cycle, modul, komentar, serta lampirannya.',
  key: 'Ruang kerja Plane dan kunci API',
  where:
    'Buat kunci di Plane → Profile settings → Personal access tokens. Kunci ini hanya dipakai untuk impor ini dan dihapus setelah selesai.',
  workspace: 'Ruang kerja Plane',
  apiKey: 'Kunci API',
  next: 'Berikutnya',
  items: (n: number) => `${n} item kerja`,
}
