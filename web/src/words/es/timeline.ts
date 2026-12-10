import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Cronología',
  scale: 'Escala',
  weeks: 'Semanas',
  months: 'Meses',
  today: 'Hoy',
  namesWidth: 'Ancho de los nombres de las tareas',
  fold: (list: string) => `Contraer ${list}`,
  unfold: (list: string) => `Expandir ${list}`,
  span: (title: string, from: string, to: string) => `${title}, del ${from} al ${to}`,
  clearDates: 'Quitar fechas',
  showDates: (day: string) => `Mostrar fechas · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, vence el ${day}`,
  startOnly: (title: string, day: string) => `${title}, empieza el ${day}`,
}
