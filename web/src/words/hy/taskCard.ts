import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Այս առաջադրանքը ջնջվել է, կամ Դուք դրան մուտք չունեք։',
  age: (n: number) => `${n} օր`,
  created: (date: string) => `Ստեղծվել է՝ ${date}`,
  updated: (date: string) => `Թարմացվել է՝ ${date}`,
}
