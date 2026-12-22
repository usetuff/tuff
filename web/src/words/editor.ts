import { say } from '../data/words.js'

/** The body being written: its blocks, its bars and the files in it — `ui/Editor.tsx`. */
export const EDITOR = say('editor', 'EDITOR', {
  /* A file in the body. */
  uploading: (percent: number) => `Uploading · ${percent}%`,
  downloadName: (name: string) => `Download ${name}`,
  download: 'Download',
  removeName: (name: string) => `Remove ${name}`,
  remove: 'Remove',
  openName: (name: string) => `Open ${name}`,
  open: 'Open',

  /* Files held over the screen a body is on — `docs/specs/drop-files.md`. */
  dropIntoPost: 'Drop to add to the announcement',
  dropIntoDescription: 'Drop to add to the description',
  dropIntoDocument: 'Drop to add to the document',

  /* The blocks `/` and `+` offer. What is typed after the slash narrows
     them by these words. */
  heading: 'Heading',
  subheading: 'Subheading',
  bulletedList: 'Bulleted list',
  numberedList: 'Numbered list',
  quote: 'Quote',
  codeBlock: 'Code block',
  /* A formula in LaTeX, drawn. The a word;
     `formulaFind` is what else typed after the slash finds it. */
  formula: 'Formula',
  formulaFind: 'math equation LaTeX',
  divider: 'Divider',
  table: 'Table',
  link: 'Link',
  pictureOrFile: 'Picture or file',
  /* A chip for a doc or a task of the project.
     Notion's "Link to page", with the chat's "doc"; the French a button's
     infinitive, as "Mentionner un document" is. `linkToFind` is what else
     typed after the slash finds it. */
  linkTo: 'Link to a doc or task',
  linkToFind: 'page document mention',
  /* Under # when nothing in the project matches what was typed. */
  noLinkable: 'No matching docs or tasks',
  /* Two blocks that stand out and fold away. The
     words Notion uses for them in each language. */
  callout: 'Callout',
  toggle: 'Toggle',
  /* On the bar over chosen words.
     Google Docs' and Asana's French. */
  comment: 'Comment',
  makeTask: 'Make a task',
  /* A link to one paragraph or heading of a document.
     Notion's "Copy link to block" said with the
     block's own name; the bar's button says only what it does. */
  copyLink: 'Copy link',
  copyLineLink: 'Copy link to this line',
  copyParagraphLink: 'Copy link to this paragraph',
  copyHeadingLink: 'Copy link to this heading',
  lineLinkCopied: 'Link copied',
  lineLinkNotCopied: 'Couldn’t copy link',
  /* The chip a line became. */
  makingTask: 'Making…',
  completeTask: 'Mark complete',
  reopenTask: 'Mark incomplete',
  /* The first words of a task made from a document's line, before the document. */
  fromDocument: 'From',
  /* A callout's emoji, pressed: its look. */
  calloutLook: 'Change the icon and colour',
  tones: 'Colour',
  toneGrey: 'Grey',
  toneBlue: 'Blue',
  toneGreen: 'Green',
  toneYellow: 'Yellow',
  toneRed: 'Red',
  /* A toggle's own arrow, and what its empty first line says. */
  openToggle: 'Show what’s inside',
  foldToggle: 'Hide what’s inside',
  toggleTitle: 'Toggle',
  toggleEmpty: 'Empty toggle. Write inside it.',
  /* The headings beside a long document. */
  outline: 'On this page',

  /* A table's own tools, on the bar over it and on a phone's dock. */
  addRow: 'Add a row',
  addColumn: 'Add a column',
  removeRow: 'Remove the row',
  removeColumn: 'Remove the column',
  deleteTable: 'Delete the table',
  headerRow: 'Header row',
  header: 'Header',
  plusRow: '+ Row',
  plusColumn: '+ Column',
  minusRow: '− Row',
  minusColumn: '− Column',
  /* The same on the phone's dock, where there is less room. */
  plusRowShort: '+Row',
  plusColShort: '+Col',
  minusRowShort: '−Row',
  minusColShort: '−Col',

  /* The phone's dock. */
  back: 'Back',
  text: 'Text',
  styles: 'Styles',

  /* A link written over the words it goes on. */
  pasteLink: 'Paste or type a link',
  removeLink: 'Remove link',
  applyLink: 'Apply link',
  /* Beside a link tapped while the body is written in, on a touch screen — docs/specs/rich-text.md. */
  openLink: 'Open link',
  apply: 'Apply',
})
