import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Chronologie',
  scale: 'Échelle',
  weeks: 'Semaines',
  months: 'Mois',
  today: 'Aujourd’hui',
  namesWidth: 'Largeur des noms de tâches',
  fold: (list: string) => `Réduire ${list}`,
  unfold: (list: string) => `Développer ${list}`,
  span: (title: string, from: string, to: string) => `${title}, du ${from} au ${to}`,
  clearDates: 'Supprimer les dates',
  showDates: (day: string) => `Afficher les dates · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, échéance le ${day}`,
  startOnly: (title: string, day: string) => `${title}, début le ${day}`,
}
