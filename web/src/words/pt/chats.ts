import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: 'Conversas',
  start: 'Nova conversa',
  left: 'Pessoas que saíram',
  leftAbout: 'Essas pessoas foram removidas do espaço de trabalho ou excluíram a conta. Você ainda pode ler essas conversas.',
  direct: 'Mensagem direta',
  unread: 'Não lidas',
  markAllRead: 'Marcar tudo como lido',
  noUnread: 'Nenhuma mensagem não lida',
}
