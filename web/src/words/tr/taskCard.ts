import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Bu görev silindi veya ona erişiminiz yok.',
  age: (n: number) => `${n} g`,
  created: (date: string) => `Oluşturulma: ${date}`,
  updated: (date: string) => `Güncelleme: ${date}`,
}
