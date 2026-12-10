import { say } from '../data/words.js'

/** A document's versions — `ui/VersionHistory.tsx`. As Google Docs says them. */
export const VERSION_HISTORY = say('versionHistory', 'VERSION_HISTORY', {
  title: 'Version history',
  current: 'Current version',
  /* The body a document had before it kept versions: nobody to name. */
  earliest: 'Earliest saved version',
  restoredFrom: (n: number) => `Restored from version ${n}`,
  restore: 'Restore this version',
  restoring: 'Restoring…',
  restored: 'Version restored',
  couldNotRestore: 'Couldn’t restore this version. Try again.',
  couldNotLoad: 'Couldn’t load version history. Try again.',
  empty: 'No earlier versions yet. Versions are saved as the document is edited.',
  emptyBody: 'This version is empty.',
})
