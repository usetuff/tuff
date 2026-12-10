import { say } from '../data/words.js'

/** A picture made fit to be a mark, and why one is refused — `data/picture.ts`. */
export const PICTURE = say('picture', 'PICTURE', {
  cantShow: 'Browsers can’t show this type of image. Use a PNG, JPEG, GIF or WebP.',
  gifTooBig: 'An animated GIF can be up to 2 MB.',
  cantRead: 'Couldn’t read this image. Try a different file.',
})
