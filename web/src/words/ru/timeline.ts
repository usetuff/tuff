import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Временная шкала',
  scale: 'Масштаб',
  weeks: 'Недели',
  months: 'Месяцы',
  today: 'Сегодня',
  namesWidth: 'Ширина названий задач',
  fold: (list: string) => `Свернуть: ${list}`,
  unfold: (list: string) => `Развернуть: ${list}`,
  span: (title: string, from: string, to: string) => `${title}, ${from} – ${to}`,
  clearDates: 'Убрать даты',
  showDates: (day: string) => `Показать даты · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, срок: ${day}`,
  startOnly: (title: string, day: string) => `${title}, начало: ${day}`,
}
