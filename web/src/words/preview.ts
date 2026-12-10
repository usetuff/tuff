import { LOCALE, say } from '../data/words.js'

const n = (v: number) => v.toLocaleString(LOCALE)

/** A file opened over the page — `ui/FileView.tsx`. */
export const PREVIEW = say('preview', 'PREVIEW', {
  tooBig: 'Too big to preview. Download it to open it.',
  failed: 'This file can’t be previewed. Download it to open it.',
  /* Under a table cut to its first rows; the total when it is known. */
  firstRows: (shown: number, total: number | null) => (total === null ? `First ${n(shown)} rows` : `First ${n(shown)} of ${n(total)} rows`),
  firstColumns: (shown: number, total: number) => `first ${n(shown)} of ${n(total)} columns`,
  rows: (total: number) => (total === 1 ? '1 row' : `${n(total)} rows`),
  emptySheet: 'This sheet is empty.',
  sheets: 'Sheets',
  /* A picture inside a Word file that the preview does not draw. */
  picturesLeftOut: 'Some pictures aren’t shown here. Download the file to see them.',
  emptyFile: 'This file is empty.',
})
