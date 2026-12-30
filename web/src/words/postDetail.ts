import { say } from '../data/words.js'

/** An announcement, opened — `ui/PostDetail.tsx`. */
export const POST_DETAIL = say('postDetail', 'POST_DETAIL', {
  back: 'Back to Announcements',
  /* Following it. As a task's pill says it. */
  subscribe: 'Subscribe',
  subscribed: 'Subscribed',
  gone: 'This announcement isn’t available. It may have been deleted, or it’s in a project you’re not on.',
  unsaved: 'Couldn’t save. Try again — your changes are still here.',
  more: 'More',
  linkCopied: 'Link copied',
  couldNotCopy: 'Couldn’t copy link',
  copyLink: 'Copy link',
  deletePost: 'Delete announcement',
  /* On an agent's announcement, to whoever may change it — its title and
     words open until Done. */
  editPost: 'Edit announcement',
  doneEditing: 'Done',
  deleteTheirs: (who: string) => `Delete ${who}’s announcement for everyone? You can undo this right after.`,
  /* The toast after it. */
  deleted: (title: string) => `Deleted ${title}`,
  keep: 'Cancel',
  deleteIt: 'Delete',
  /* After the date: how often a check-in is asked, as its author wrote it —
     "Every Monday". */
  asked: (schedule: string) => ` · asked ${schedule}`,
  whatAbout: 'What is it about?',
  nothingWritten: 'Nothing written yet.',
  /* How the project is doing, said by an announcement. */
  projectStatus: 'Project status',
  noStatus: 'No status',
  onTrack: 'On track',
  atRisk: 'At risk',
  offTrack: 'Off track',
  /* An announcement kept as its author's draft.
     As a document's draft says it (`words/fileDetail.ts`). */
  draft: 'Draft',
  publish: 'Publish',
  draftOnlyYou: 'Only you can see this draft',
  couldNotPublish: 'Couldn’t publish. Try again.',
})
