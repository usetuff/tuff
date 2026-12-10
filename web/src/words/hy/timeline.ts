import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Ժամանակագիծ',
  scale: 'Մասշտաբ',
  weeks: 'Շաբաթներ',
  months: 'Ամիսներ',
  today: 'Այսօր',
  namesWidth: 'Առաջադրանքների անունների լայնությունը',
  fold: (list: string) => `Ծալել՝ ${list}`,
  unfold: (list: string) => `Բացել՝ ${list}`,
  span: (title: string, from: string, to: string) => `${title}, ${from} – ${to}`,
  clearDates: 'Հեռացնել ամսաթվերը',
  showDates: (day: string) => `Ցույց տալ ամսաթվերը · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, ժամկետը՝ ${day}`,
  startOnly: (title: string, day: string) => `${title}, սկիզբը՝ ${day}`,
}
