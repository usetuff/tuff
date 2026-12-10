import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Mensagem direta',
  chat: 'Conversas',
  moreProjects: (n: number) => (one(n) ? `Mais ${n} projeto` : `Mais ${n} projetos`),
  moreChats: (n: number) => (one(n) ? `Mais ${n} conversa` : `Mais ${n} conversas`),
  showInList: 'Mostrar na lista',
  hide: 'Ocultar',
  hidden: 'Ocultas',
  leaveChannel: 'Sair do canal',
  leaveName: (room: string) => `Sair de #${room}?`,
  leaveChosen: (room: string) => `Você vai deixar de ver #${room}. Alguém do canal pode adicionar você de novo.`,
  leaveOpen: (room: string) =>
    `#${room} continua aberto para todos no projeto. Ele vai para as outras conversas, e você só recebe notificações quando alguém mencionar você.`,
  leave: 'Sair',
  leaving: 'Saindo…',
  cancel: 'Cancelar',
  couldntLeave: 'Não foi possível sair. Tente novamente.',
  showLess: 'Mostrar menos',
}
