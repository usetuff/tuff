import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: '文件太大，无法预览。请下载后打开。',
  failed: '无法预览此文件。请下载后打开。',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `前 ${count(shown)} 行` : `前 ${count(shown)} 行，共 ${count(total)} 行`,
  firstColumns: (shown: number, total: number) => `前 ${count(shown)} 列，共 ${count(total)} 列`,
  rows: (total: number) => `${count(total)} 行`,
  emptySheet: '此工作表为空。',
  sheets: '工作表',
  picturesLeftOut: '部分图片未在此显示。下载文件即可查看。',
  emptyFile: '此文件为空。',
}
