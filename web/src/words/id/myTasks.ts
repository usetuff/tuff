import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: 'Ditugaskan',
  created: 'Dibuat',
  subscribed: 'Diikuti',
  noneAssigned: 'Tidak ada tugas untuk Anda',
  noneAssignedBody: 'Tugas yang ditugaskan kepada Anda di proyek mana pun muncul di sini.',
  noneCreated: 'Tidak ada tugas yang Anda buat',
  noneCreatedBody: 'Tugas yang Anda buat di proyek mana pun muncul di sini.',
  noneSubscribed: 'Tidak ada tugas yang diikuti',
  noneSubscribedBody: 'Anda otomatis mengikuti tugas yang Anda buat atau komentari, dan tugas itu muncul di sini.',
  noActivity: 'Belum ada aktivitas',
  noActivityBody: 'Tugas yang Anda buat, ubah, selesaikan, atau komentari muncul di sini, yang terbaru di atas.',
}
