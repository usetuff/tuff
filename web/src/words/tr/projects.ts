import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Henüz proje yok.',
  whatAProjectIs: 'Bir proje; görevlerini, sohbetini, belgelerini ve duyurularını tek bir yerde tutar.',
  archive: 'Arşivle',
  more: 'Diğer',
  moveToBin: 'Çöp kutusuna taşı',
  unarchive: 'Arşivden çıkar',
  restore: 'Geri yükle',
  deletePermanently: 'Kalıcı olarak sil',
  pressAgain: 'Tekrar basın',
  archivedOn: (day: string) => `arşivlendi: ${day}`,
  deletedOn: (day: string, left: string) => `silindi: ${day} · ${left}`,
  lessThanADay: 'bir günden az kaldı',
  daysLeft: (n: number) => `${count(n)} gün kaldı`,
}
