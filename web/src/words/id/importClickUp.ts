import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Setiap list menjadi proyek, beserta tugas, status, tag, subtugas, checklist, dan komentarnya.',
  key: 'Token API ClickUp',
  where: 'Buat di ClickUp → Settings → Apps → API Token. Token ini hanya dipakai untuk impor ini dan dihapus setelah selesai.',
  token: 'Token API',
  findLists: 'Cari list',
  next: 'Berikutnya',
  chooseAll: (name: string) => `Pilih semua list di ${name}`,
  tooMany: 'Pilih maksimal 50 list.',
  pace: 'Paket ClickUp yang lebih kecil mengizinkan sekitar 2.000 tugas per jam.',
}
