import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Tugas ini sudah dihapus atau Anda tidak punya akses ke tugas ini.',
  age: (n: number) => `${n} hr`,
  created: (date: string) => `Dibuat ${date}`,
  updated: (date: string) => `Diperbarui ${date}`,
  completed: (title: string) => `${title} diselesaikan`,
  completeAsk: (title: string) => `Selesaikan “${title}”?`,
  completeParts: (n: number) => `${n} subtugas yang masih terbuka juga akan diselesaikan.`,
  complete: 'Selesaikan',
}
