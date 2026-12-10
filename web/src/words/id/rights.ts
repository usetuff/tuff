import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: 'Buat tugas',
  deleteTasks: 'Hapus tugas',
  createChannels: 'Buat saluran',
  deleteChannels: 'Hapus saluran',
  editOthers: 'Edit tugas orang lain',
  changeSettings: 'Ubah pengaturan',
  editOthersHint: 'Termasuk pengumuman, dokumen, dan komentar mereka',
  deleteTasksHint: 'Termasuk dokumen, file, dan tautan orang lain',
}
