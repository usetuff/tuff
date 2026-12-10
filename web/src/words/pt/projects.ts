import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Nenhum projeto ainda.',
  whatAProjectIs: 'Um projeto reúne tarefas, chat, documentos e comunicados em um só lugar.',
  archive: 'Arquivar',
  more: 'Mais',
  moveToBin: 'Mover para a lixeira',
  unarchive: 'Desarquivar',
  restore: 'Restaurar',
  deletePermanently: 'Excluir permanentemente',
  pressAgain: 'Pressione de novo',
  archivedOn: (day: string) => `arquivado em ${day}`,
  deletedOn: (day: string, left: string) => `excluído em ${day} · ${left}`,
  lessThanADay: 'falta menos de um dia',
  daysLeft: (n: number) => (one(n) ? `falta ${n} dia` : `faltam ${n} dias`),
}
