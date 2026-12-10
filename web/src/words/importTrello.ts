import { LOCALE, one, say } from '../data/words.js'

const count = (n: number) => n.toLocaleString(LOCALE)

/** Bringing a Trello board across from its JSON export — `ui/import/Trello.tsx`. */
export const IMPORT_TRELLO = say('importTrello', 'IMPORT_TRELLO', {
  title: 'Trello board export',
  where: 'In Trello, open the board’s menu → Share → Export as JSON, then choose the file here. It’s read in this browser.',
  choose: 'Choose file',
  reading: 'Reading…',
  notBoard: 'That isn’t a Trello board export.',
  tooBig: 'That file is over 200 MB.',
  tooMany: 'That board has more than 20,000 cards.',
  board: (cards: number, comments: number) =>
    `${count(cards)} ${one(cards) ? 'card' : 'cards'}, ${count(comments)} ${one(comments) ? 'comment' : 'comments'}`,
  archived: 'Bring archived cards',
  archivedHint: (n: number) => `${count(n)} archived ${one(n) ? 'card goes' : 'cards go'} into a list named Archived.`,
  loses: 'Uploaded files are named with a link to the card. Comments older than Trello’s last 1,000 actions stay in Trello.',
  hint: 'The board becomes a project, with its lists, cards and their numbers, labels, dates, checklists and comments.',
  sending: (n: number, of: number) => `Importing… ${count(n)} of ${count(of)}`,
  keepOpen: 'Keep this page open until it finishes.',
})
