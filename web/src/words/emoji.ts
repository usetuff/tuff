import { say } from '../data/words.js'

/** The emoji picker — `ui/EmojiPicker.tsx`, `docs/specs/emoji.md`. */
export const EMOJI = say('emoji', 'EMOJI', {
  search: 'Search emoji',
  recent: 'Recently used',
  people: 'Smileys & people',
  nature: 'Animals & nature',
  food: 'Food & drink',
  activities: 'Activities',
  travel: 'Travel & places',
  objects: 'Objects',
  symbols: 'Symbols',
  flags: 'Flags',
  skinTone: 'Skin tone',
  tones: ['Default', 'Light', 'Medium-light', 'Medium', 'Medium-dark', 'Dark'],
  noneFound: (q: string) => `No emoji for “${q}”`,
  pickOne: 'Pick an emoji',
})
