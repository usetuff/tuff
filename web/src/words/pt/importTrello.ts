import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { LOCALE, one } from './grammar.js'

const count = (n: number) => n.toLocaleString(LOCALE)

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Exportação de quadro do Trello',
  where: 'No Trello, abra o menu do quadro → Compartilhar → Exportar como JSON e escolha o arquivo aqui. Ele é lido neste navegador.',
  choose: 'Escolher arquivo',
  reading: 'Lendo…',
  notBoard: 'Isso não é uma exportação de quadro do Trello.',
  tooBig: 'Esse arquivo tem mais de 200 MB.',
  tooMany: 'Esse quadro tem mais de 20.000 cartões.',
  board: (cards: number, comments: number) =>
    `${count(cards)} ${one(cards) ? 'cartão' : 'cartões'}, ${count(comments)} ${one(comments) ? 'comentário' : 'comentários'}`,
  archived: 'Trazer cartões arquivados',
  archivedHint: (n: number) => `${count(n)} ${one(n) ? 'cartão arquivado vai' : 'cartões arquivados vão'} para uma lista chamada Archived.`,
  loses:
    'Os arquivos enviados recebem o nome com um link para o cartão. Comentários anteriores às últimas 1.000 ações do Trello ficam no Trello.',
  hint: 'O quadro vira um projeto, com suas listas, cartões e respectivos números, etiquetas, datas, checklists e comentários.',
  sending: (n: number, of: number) => `Importando… ${count(n)} de ${count(of)}`,
  keepOpen: 'Mantenha esta página aberta até terminar.',
}
