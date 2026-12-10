import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'Bu hafta',
  thisMonth: 'Bu ay',
  week: 'Hafta',
  month: 'Ay',
  took: 'Alınan',
  finished: 'Tamamlanan',
  open: 'Şu an açık',
  questions: 'Sorular',
  nAnswered: (n: number) => `${count(n)} yanıtlandı`,
  tokens: 'Token',
  noPrice: 'Fiyat yok',
  latest: 'En son',
  nothingThisWeek: 'Bu hafta bir şey yok.',
  nothingThisMonth: 'Bu ay bir şey yok.',
  noTasks: 'Görev yok.',
  showMore: 'Daha fazla göster',
  nQuestions: (n: number) => `${count(n)} soru`,
  tile: (label: string, n: string) => `${label}: ${n}`,
}
