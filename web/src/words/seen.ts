import { one, say } from '../data/words.js'

/** What is seen: the French agrees with it — *une annonce vue*, *un document vu*. */
export type SeenThing = 'post' | 'file'
/**
 * Seen by, under an announcement and in a document's head —
 * `ui/SeenBy.tsx`. Basecamp's two words, and
 * Slack's "Vu par" in French.
 */
export const SEEN = say('seen', 'SEEN', {
  seenBy: (_k: SeenThing) => 'Seen by',
  notYet: (_k: SeenThing) => 'Not seen yet',
  /* The line under an announcement: "Seen by Ann, Bruno and 3 others". */
  seenByNames: (_k: SeenThing, names: string) => `Seen by ${names}`,
  notYetNames: (_k: SeenThing, names: string) => `Not seen yet: ${names}`,
  everyone: (_k: SeenThing) => 'Seen by everyone',
  /* A document's ⋯ row: "Seen by 3 of 5". */
  seenOf: (_k: SeenThing, n: number, of: number) => `Seen by ${n} of ${of}`,
  /* Names, joined as a person says them. */
  two: (a: string, b: string) => `${a} and ${b}`,
  andMore: (names: string, n: number) => `${names} and ${n} ${one(n) ? 'other' : 'others'}`,
  you: ' · you',
})

/**
 * Seen by on a chat message, behind its ⋯.
 * A message is *un message*: "Vu par", as Slack and WhatsApp say it.
 */
export const MESSAGE_SEEN = say('seen', 'MESSAGE_SEEN', {
  /* The menu's row before its answer is in hand: one height, the words fill in. */
  seenBy: 'Seen by',
  /* "Seen by 3 of 5". */
  seenOf: (n: number, of: number) => `Seen by ${n} of ${of}`,
  everyone: 'Seen by everyone',
  notYet: 'Not seen yet',
  /* The list's two parts. */
  seen: 'Seen',
  notYetPart: 'Not yet',
  /* Under a part the answer does not hold whole. */
  more: (n: number) => `and ${n} more`,
  agent: ' · agent',
})
