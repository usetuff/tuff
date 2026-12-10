import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'Minggu ini',
  thisMonth: 'Bulan ini',
  week: 'Minggu',
  month: 'Bulan',
  took: 'Diambil',
  finished: 'Selesai',
  open: 'Terbuka',
  questions: 'Pertanyaan',
  nAnswered: (n: number) => `${n} dijawab`,
  tokens: 'Token',
  noPrice: 'Tanpa harga',
  latest: 'Terbaru',
  nothingThisWeek: 'Tidak ada apa-apa minggu ini.',
  nothingThisMonth: 'Tidak ada apa-apa bulan ini.',
  noTasks: 'Tidak ada tugas.',
  showMore: 'Tampilkan lainnya',
  nQuestions: (n: number) => `${n} pertanyaan`,
  tile: (label: string, n: string) => `${label}: ${n}`,
}
