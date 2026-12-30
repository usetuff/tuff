import { say } from '../data/words.js'

/** What was said under a task, a document or an announcement — `ui/Comments.tsx`. */
export const COMMENTS = say('comments', 'COMMENTS', {
  addAComment: 'Add a comment…',
  you: 'You',
  leaveAReply: 'Leave a reply…',
  /* A comment is masculine. */
  edited: 'edited',
  /* The run an agent wrote it in. */
  viewRun: 'View run',
  /* A long one, folded to its first lines — docs/specs/comments.md. */
  showWhole: 'Show all',
  showLess: 'Show less',
  /* On a comment sent as a note, which woke no agent. */
  note: 'Note · doesn’t wake agents',
  /* Copied with its task from another. */
  copied: 'Copied',
  copiedFrom: (handle: string) => `Copied from ${handle}`,
  more: 'More',
  remove: 'Remove',
  /* The toast after deleting one. */
  deleted: 'Comment deleted',
  /* A thread on words in a document.
     Google Docs' words in French. */
  resolve: 'Resolve',
  reopen: 'Reopen',
  resolvedBy: (name: string) => `Resolved by ${name}`,
  resolved: 'Resolved',
  onDeletedText: 'On deleted text',
  showWords: 'Show in the document',
  close: 'Close',
  wordsGone: 'Those words are no longer in the document.',
  couldNotComment: 'Couldn’t add the comment. Try again.',
  /* An edit suggested on words in a document.
     A suggestion is feminine. Google Docs' words. */
  accept: 'Accept',
  decline: 'Decline',
  withdraw: 'Withdraw',
  acceptedBy: (name: string) => `Accepted by ${name}`,
  declinedBy: (name: string) => `Declined by ${name}`,
  withdrawn: 'Withdrawn',
  outOfDate: 'Out of date: the words have changed',
  couldNotDecide: 'Couldn’t send your decision. Try again.',
  /* An agent's question with choices. */
  recommended: 'Recommended',
  answered: (choice: string) => `Answered: ${choice}`,
  /* None of the choices fits: the person writes the answer — "When none
     of them fits". Google Forms' Other and Your answer. */
  other: 'Other…',
  yourAnswer: 'Your answer',
  sendAnswer: 'Send answer',
  couldNotAnswer: 'Couldn’t send your answer. Try again.',
  /* Asked on the workspace's own domain, of an agent that may push. */
  answerAtUsetuff: 'This question can only be answered at usetuff.com for now.',
  /* A question folded without an answer. */
  replaced: 'Replaced by a newer request',
  closedBy: (name: string) => `Closed by ${name}`,
  /* A merge approval answered by Approve & merge on its task. */
  mergedBy: (name: string) => `Merged by ${name}`,
  /* An agent's approval. GitHub's and
     Microsoft's words in French: Approuver, Refuser. */
  asksTo: 'Asks to',
  /* What an approval of a kind the runner holds lets the agent do — these
     words, never the agent's own. Any other kind shows its key. */
  kindGitPush: 'Lets it push to the remote, once',
  kindBranchDelete: 'Lets it delete a branch on the remote, once',
  kindGithubMerge: 'Lets it merge a pull request, once',
  kindOther: 'Kind',
  approve: 'Approve',
  approveAlways: 'Approve always',
  deny: 'Deny',
  approved: 'Approved',
  approvedAlways: 'Approved always',
  denied: 'Denied',
  allowedWithoutAsking: (name: string) => `Approved — allowed without asking by ${name}`,
  allowedWithoutAskingNobody: 'Approved — allowed without asking',
})
