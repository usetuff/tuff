import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Linimasa',
  scale: 'Skala',
  weeks: 'Minggu',
  months: 'Bulan',
  today: 'Hari ini',
  namesWidth: 'Lebar nama tugas',
  fold: (list: string) => `Ciutkan ${list}`,
  unfold: (list: string) => `Luaskan ${list}`,
  span: (title: string, from: string, to: string) => `${title}, ${from} sampai ${to}`,
  clearDates: 'Hapus tanggal',
  showDates: (day: string) => `Tampilkan tanggal · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, tenggat ${day}`,
  startOnly: (title: string, day: string) => `${title}, mulai ${day}`,
}
