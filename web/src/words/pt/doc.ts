import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Anterior',
  next: 'Próximo',
  markUp: 'Desenhar',
  arrow: 'Seta',
  box: 'Caixa',
  pen: 'Caneta',
  addToReply: 'Adicionar à sua resposta',
  markFailed: 'Não foi possível preparar a imagem. Tente de novo.',
  gone: (name: string) => `${name} não está mais disponível`,
  privatePicture: 'Imagem indisponível',
  offline: (name: string) => `${name} não está disponível offline`,
  downloadName: (name: string) => `Baixar ${name}`,
  download: 'Baixar',
  file: 'Arquivo',
  couldNotShow: 'Não foi possível exibir este conteúdo.',
  attachments: (n: number) => (one(n) ? `${n} anexo` : `${n} anexos`),
  downloadAll: 'Baixar tudo',
  open: 'Abrir',
}
