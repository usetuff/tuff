import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `Sobre ${name}`,
  openTheirPage: 'Abrir a página em Pessoas e agentes',
  couldNotLoad: 'Não foi possível carregar este perfil.',
  removed: 'Não faz mais parte deste espaço de trabalho',
  removedSays: 'As mensagens e tarefas continuam onde estavam. Esta pessoa não pode mais entrar neste espaço de trabalho.',
  localTime: (clock: string) => `${clock} no horário local`,
  message: 'Enviar mensagem',
  projectsYouShare: 'Projetos em comum',
  nOpen: (n: number) => `${n} ${one(n) ? 'aberta' : 'abertas'}`,
  nOverdue: (n: number) => `${n} ${one(n) ? 'atrasada' : 'atrasadas'}`,
  nDone: (n: number) => `${n} ${one(n) ? 'concluída' : 'concluídas'} em 30 dias`,
  assignedTo: (self: boolean, name: string, n: number) =>
    `${self ? 'Atribuídas a você' : `Atribuídas a ${name}`} · ${n} ${one(n) ? 'aberta' : 'abertas'}`,
}
