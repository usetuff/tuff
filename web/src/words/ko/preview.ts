import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: '너무 커서 미리 볼 수 없어요. 다운로드해서 여세요.',
  failed: '이 파일은 미리 볼 수 없어요. 다운로드해서 여세요.',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `처음 ${count(shown)}행` : `전체 ${count(total)}행 중 처음 ${count(shown)}행`,
  firstColumns: (shown: number, total: number) => `전체 ${count(total)}열 중 처음 ${count(shown)}열`,
  rows: (total: number) => `${count(total)}행`,
  emptySheet: '빈 시트예요.',
  sheets: '시트',
  picturesLeftOut: '일부 사진은 여기에 표시되지 않아요. 보려면 파일을 다운로드하세요.',
  emptyFile: '빈 파일이에요.',
}
