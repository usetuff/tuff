import { say } from '../data/words.js'

/** The line a message is written on — `ui/ChatComposer.tsx`. */
export const COMPOSER = say('chatComposer', 'COMPOSER', {
  message: 'Message',
  pasteLink: 'Paste or type a link',
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  link: 'Link',
  numbered: 'Numbered list',
  bulleted: 'Bulleted list',
  quote: 'Quote',
  code: 'Code',
  codeBlock: 'Code block',
  removeGif: 'Remove GIF',
  hideFormatting: 'Hide formatting',
  showFormatting: 'Show formatting',
  emoji: 'Emoji',
  gif: 'GIF',
  mentionSomeone: 'Mention someone',
  mentionTask: 'Mention a task',
  mentionDoc: 'Mention a doc',
  /** The tools that did not fit on a narrow line, behind one button. */
  more: 'More',
  /** The heading over what `#` found. */
  matching: (only: 'task' | 'doc' | null, q: string) =>
    `${only === 'doc' ? 'Docs' : only === 'task' ? 'Tasks' : 'Tasks and docs'} matching “${q}”`,
  typeTitleWord: 'Type a word from the title',
  /** The example is a handle from the list — `MYP-61` — or, with none, "a code". */
  typeTitleOrCode: (code: string | null) => `Type a title, a number or ${code ?? 'a code'}`,
  noDocs: 'No matching docs in projects you share',
  noTasks: 'No matching tasks in projects you share',
  noTasksOrDocs: 'No matching tasks or docs in projects you share',
  /** The whole room as one name, in the list under `@` and in the message. */
  everyone: 'everyone',
  everyoneHere: 'Everyone in this room',
  searchKlipy: 'Search KLIPY',
  gifsFailed: 'Couldn’t load GIFs. Try again.',
  noGifs: 'No GIFs found.',
})
