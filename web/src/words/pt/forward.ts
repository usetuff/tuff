import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Encaminhar',
  head: 'Encaminhar mensagem',
  find: 'Canal ou pessoa',
  channels: 'Canais',
  people: 'Pessoas',
  nothing: 'Nada nem ninguém com esse nome.',
  note: 'Adicione uma nota',
  closed: 'Esta mensagem é de uma conversa privada.',
  oneWillRead: (who: string) => `${who} poderá ler esta mensagem e abrir os arquivos dela.`,
  oneWillReadOnly: (who: string) => `${who} poderá ler esta mensagem.`,
  everyoneWillRead: (where: string) => `Todos em ${where} poderão ler esta mensagem e abrir os arquivos dela.`,
  everyoneWillReadOnly: (where: string) => `Todos em ${where} poderão ler esta mensagem.`,
  sent: (where: string) => `Encaminhada para ${where}`,
  forwarded: 'Encaminhada',
  from: (where: string) => `De ${where}`,
  fromDirect: 'De uma mensagem direta',
  full: 'O espaço de trabalho está sem armazenamento, então os arquivos não podem ser enviados.',
  failed: 'Não foi possível encaminhar a mensagem. Tente de novo.',
}
