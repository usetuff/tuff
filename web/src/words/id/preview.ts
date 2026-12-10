import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Terlalu besar untuk pratinjau. Unduh untuk membukanya.',
  failed: 'Pratinjau file ini tidak tersedia. Unduh untuk membukanya.',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `${count(shown)} baris pertama` : `${count(shown)} baris pertama dari ${count(total)}`,
  firstColumns: (shown: number, total: number) => `${count(shown)} kolom pertama dari ${count(total)}`,
  rows: (total: number) => `${count(total)} baris`,
  emptySheet: 'Sheet ini kosong.',
  sheets: 'Sheet',
  picturesLeftOut: 'Beberapa gambar tidak ditampilkan di sini. Unduh file untuk melihatnya.',
  emptyFile: 'File ini kosong.',
}
