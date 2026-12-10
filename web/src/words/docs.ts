import { say } from '../data/words.js'

/** A project's Files, the list — `ui/Docs.tsx`. */
export const DOCS = say('docs', 'DOCS', {
  /* Where a file was first put, when the task has no handle. */
  task: 'Task',

  /* The kinds the list narrows to — `docs/specs/docs.md`, "Four kinds and
     whose". Uploads, not Files: the tool itself is Files now. */
  docs: 'Docs',
  images: 'Images',
  uploads: 'Uploads',
  links: 'Links',

  /* Whose — Google Drive's words, and its French. */
  recent: 'Recent',
  mine: 'My documents',
  sharedWithMe: 'Shared with me',
  whose: 'Whose',
  kinds: 'Kind',

  /* The filters over one list. Drive's
     Type chip and its "All types", and the phone's one Filter button. */
  type: 'Type',
  allTypes: 'All types',
  filter: 'Filter',
  filters: 'Filters',
  clearType: 'Clear type',
  clearWhose: 'Show everyone’s',

  /* Dragging a row into a folder, and the toast after — Drive's words. */
  moveToName: (name: string) => `Move to ${name}`,
  uploadToName: (name: string) => `Upload to ${name}`,
  movedTo: (name: string) => `Moved to ${name}`,
  dragToMove: 'Drag to move',

  /* The bin. Apple's
     words for it (Files, Photos, Notes), and its French. */
  recentlyDeleted: 'Recently Deleted',
  binEmpty: (n: number) => `Nothing deleted in the last ${n} days.`,
  binHint: (n: number) => `Deleted files stay here for ${n} days, then go for good.`,
  deletedBy: (name: string) => `Deleted by ${name}`,
  deletedByYou: 'Deleted by you',
  daysLeft: (n: number) => (n === 1 ? '1 day left' : `${n} days left`),
  restore: 'Restore',
  restoreName: (name: string) => `Restore ${name}`,
  deleteForever: 'Delete forever',
  deleteForeverName: (name: string) => `Delete ${name} forever`,
  deleteForeverAsk: (name: string) => `Delete “${name}” forever?`,
  cannotBeUndone: 'It goes now, with its comments, and this can’t be undone.',
  /* A private document goes with the files it holds. */
  andItsPictures: (n: number) => (n === 1 ? 'The file in it goes too.' : `The ${n} files in it go too.`),

  /* A pinned row's card — `docs/specs/docs.md`, "A pinned document is a page". */
  updated: (when: string) => `Updated ${when}`,

  /* What a link is, read from its address, when the place has no name of its own. */
  link: 'Link',
  figmaFile: 'Figma file',
  notionPage: 'Notion page',
  loomVideo: 'Loom video',
  youtubeVideo: 'YouTube video',
  miroBoard: 'Miro board',

  /* What a row is, under its name. */
  folder: 'Folder',
  document: 'Document',
  image: 'Image',
  file: 'File',

  /* A row. */
  open: (name: string) => `Open ${name}`,
  shared: 'Shared to the web',
  in: '· in',
  unpinName: (name: string) => `Unpin ${name}`,
  pinName: (name: string) => `Pin ${name}`,
  unpin: 'Unpin',
  pinToTop: 'Pin to the top',
  downloadName: (name: string) => `Download ${name}`,
  download: 'Download',
  /* A written document downloaded. Formats
     by name and extension, as Google Docs' File › Download lists them. */
  downloadAs: 'Download as',
  asMarkdown: 'Markdown (.md)',
  asPdf: 'PDF (.pdf)',
  asHtml: 'HTML (.html)',
  couldNotDownload: 'Couldn’t download it. Try again.',
  moreFor: (name: string) => `More for ${name}`,

  /* Deleting one, and Undo. */
  deleteDocument: 'Delete document',
  deleteFile: 'Delete file',
  deleteLink: 'Delete link',
  editLink: 'Edit link',
  deleted: (name: string) => `Deleted ${name}`,

  /* Adding a link. */
  addALink: 'Add a link',
  cancel: 'Cancel',
  add: 'Add',
  name: 'Name',
  optional: 'Optional',

  /* Folders. Drive's and Finder's words. */
  newFolder: 'New folder',
  folderName: 'Folder name',
  untitledFolder: 'Untitled folder',
  create: 'Create',
  save: 'Save',
  rename: 'Rename',
  renameFolder: 'Rename folder',
  deleteFolder: 'Delete folder',
  moveTo: 'Move to…',
  moveName: (name: string) => `Move “${name}”`,
  topLevel: 'Top level',
  findFolder: 'Find a folder',
  noFolderMatches: 'No folders match.',
  emptyFolder: 'This folder is empty.',
  folderGone: 'This folder isn’t available.',
  folders: 'Folders',
  whereItIs: 'Where it is',
  items: (n: number) => (n === 1 ? '1 item' : `${n} items`),
  andWhatIsInIt: (n: number) => (n === 1 ? 'The item in it goes too.' : `The ${n} items in it go too.`),
  couldNotMove: 'Couldn’t move it there.',
  /* A folder's colour and its pin. Drive's words. */
  colour: 'Colour',
  folderColour: 'Folder colour',
  colourFor: (name: string) => `Colour of ${name}`,
  defaultColour: 'Default',

  /* A file on its way up. */
  tryAgain: 'Try again',
  finishing: 'Finishing…',
  sentOf: (percent: number, size: string) => `${percent}% of ${size}`,
  dismiss: 'Dismiss',
  stopUploading: 'Stop uploading',
})
