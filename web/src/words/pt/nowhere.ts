import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'Nenhum espaço de trabalho',
  body: 'Você ainda não está em nenhum espaço de trabalho.',
  create: 'Criar espaço de trabalho',
  cantCreate: 'Peça a alguém para convidar você para o espaço de trabalho dele.',
  invited: 'Convites',
  join: 'Entrar',
  fromEmail: (host: string) => `Use o link do e-mail · ${host}`,
  joining: 'Entrando…',
  couldntJoin: 'Não foi possível entrar. Tente novamente.',
  signedInAs: (email: string) => `Conectado como ${email}`,
  signOut: 'Sair',
  deleteAccount: 'Excluir conta',
}
