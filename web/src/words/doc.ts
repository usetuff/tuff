import { one, say } from '../data/words.js'

/** A body, drawn and not edited, and the lightbox over it — `ui/Doc.tsx`. */
export const DOC = say('doc', 'DOC', {
  previous: 'Previous',
  next: 'Next',
  /* Drawing over a picture. */
  markUp: 'Draw on it',
  arrow: 'Arrow',
  box: 'Box',
  pen: 'Pen',
  addToReply: 'Add to your reply',
  markFailed: 'The picture could not be prepared. Try again.',
  gone: (name: string) => `${name} — no longer available`,
  /* A picture the reader may not open — put into a document they cannot
     see, or deleted: the server says the same of both, and must. */
  privatePicture: 'Picture unavailable',
  offline: (name: string) => `${name} — not available offline`,
  downloadName: (name: string) => `Download ${name}`,
  download: 'Download',
  /* A file's name when the body did not keep one. */
  file: 'File',
  couldNotShow: 'This couldn’t be shown.',
  attachments: (n: number) => (one(n) ? `${n} attachment` : `${n} attachments`),
  downloadAll: 'Download all',
  open: 'Open',
})
