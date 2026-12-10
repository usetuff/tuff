import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: '檔案太大，無法預覽。請下載後開啟。',
  failed: '無法預覽這個檔案。請下載後開啟。',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `前 ${count(shown)} 列` : `前 ${count(shown)} 列，共 ${count(total)} 列`,
  firstColumns: (shown: number, total: number) => `前 ${count(shown)} 欄，共 ${count(total)} 欄`,
  rows: (total: number) => `${count(total)} 列`,
  emptySheet: '這個工作表是空白的。',
  sheets: '工作表',
  picturesLeftOut: '部分圖片沒有在這裡顯示。下載檔案即可查看。',
  emptyFile: '這個檔案是空白的。',
}
