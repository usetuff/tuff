import { say } from '../data/words.js'

/** A file's size, and what it is when the size is not known — `data/bytes.ts`. */
export const BYTES = say('bytes', 'BYTES', {
  /* Octets in French: o, Ko, Mo, Go. */
  units: ['B', 'KB', 'MB', 'GB'],
  extFile: (ext: string) => `${ext} file`,
  file: 'File',
})
