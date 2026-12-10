import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: 'Linha do tempo',
  scale: 'Escala',
  weeks: 'Semanas',
  months: 'Meses',
  today: 'Hoje',
  namesWidth: 'Largura dos nomes das tarefas',
  fold: (list: string) => `Recolher ${list}`,
  unfold: (list: string) => `Expandir ${list}`,
  span: (title: string, from: string, to: string) => `${title}, de ${from} a ${to}`,
  clearDates: 'Remover datas',
  showDates: (day: string) => `Mostrar datas · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, prazo em ${day}`,
  startOnly: (title: string, day: string) => `${title}, início em ${day}`,
}
