import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Хронологія',
  scale: 'Масштаб',
  weeks: 'Тижні',
  months: 'Місяці',
  today: 'Сьогодні',
  namesWidth: 'Ширина назв завдань',
  fold: (list: string) => `Згорнути «${list}»`,
  unfold: (list: string) => `Розгорнути «${list}»`,
  span: (title: string, from: string, to: string) => `${title}, ${from} – ${to}`,
  clearDates: 'Прибрати дати',
  showDates: (day: string) => `Показати дати · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, термін: ${day}`,
  startOnly: (title: string, day: string) => `${title}, початок: ${day}`,
}
