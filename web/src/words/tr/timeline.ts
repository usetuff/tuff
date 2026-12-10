import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Zaman çizelgesi',
  scale: 'Ölçek',
  weeks: 'Haftalar',
  months: 'Aylar',
  today: 'Bugün',
  namesWidth: 'Görev adlarının genişliği',
  fold: (list: string) => `Daralt: ${list}`,
  unfold: (list: string) => `Genişlet: ${list}`,
  span: (title: string, from: string, to: string) => `${title}, ${from} – ${to}`,
  clearDates: 'Tarihleri kaldır',
  showDates: (day: string) => `Tarihleri göster · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, son tarih: ${day}`,
  startOnly: (title: string, day: string) => `${title}, başlangıç: ${day}`,
}
