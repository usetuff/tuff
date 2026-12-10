import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { LOCALE } from './grammar.js'

const n = (v: number) => v.toLocaleString(LOCALE)

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Grande demais para a prévia. Baixe para abrir.',
  failed: 'Não é possível mostrar a prévia deste arquivo. Baixe para abrir.',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `Primeiras ${n(shown)} linhas` : `Primeiras ${n(shown)} de ${n(total)} linhas`,
  firstColumns: (shown: number, total: number) => `primeiras ${n(shown)} de ${n(total)} colunas`,
  rows: (total: number) => (total < 2 ? `${total} linha` : `${n(total)} linhas`),
  emptySheet: 'Esta planilha está vazia.',
  sheets: 'Planilhas',
  picturesLeftOut: 'Algumas imagens não aparecem aqui. Baixe o arquivo para vê-las.',
  emptyFile: 'Este arquivo está vazio.',
}
