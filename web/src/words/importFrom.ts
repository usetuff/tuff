import { LOCALE, one, say } from '../data/words.js'

/* A count as the reader writes numbers: 1,204 here, 1 204 in French. */
const count = (n: number) => n.toLocaleString(LOCALE)
/* "a, b and c" — "a, b et c". */
const andList = (parts: string[], and: string) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${and} ${parts.at(-1)}`

/** Bringing work across from Linear, Jira or Asana, in the workspace's settings — `ui/ImportFrom.tsx`. */
export const IMPORT_FROM = say('importFrom', 'IMPORT_FROM', {
  head: 'Import',
  linearHint: 'Each team becomes a project, with its issues, numbers, statuses, labels, sprints and comments.',
  jiraHint: 'Each project comes with its issues and their numbers, statuses, epics, sub-tasks, sprints, comments and attachments.',
  asanaHint: 'Each project comes with its sections, tasks, subtasks, tags, comments and attachments.',
  linearKey: 'Linear API key',
  linearWhere: 'Make one in Linear → Settings → Security & access. It’s used for this import only and deleted when it ends.',
  jiraKey: 'Jira site, email and API token',
  jiraWhere: 'Make a token at id.atlassian.com → Security → API tokens. It’s used for this import only and deleted when it ends.',
  jiraSite: 'Jira site',
  jiraEmail: 'Email',
  jiraToken: 'API token',
  asanaKey: 'Asana personal access token',
  asanaWhere: 'Make one in Asana → My settings → Apps → Developer apps. It’s used for this import only and deleted when it ends.',
  /* The link beside the field, to the product's own page for its key — `ui/import/TokenPage.tsx`. */
  makeKey: 'Make a key',
  makeToken: 'Make a token',
  howToKey: 'How to make a key',
  findTeams: 'Find teams',
  findProjects: 'Find projects',
  issues: (n: number) => `${n} ${n === 1 ? 'issue' : 'issues'}`,
  tasks: (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`,
  start: 'Import',
  running: 'Importing…',
  brought: (n: number) => `${n} brought`,
  done: 'Done',
  failed: 'Stopped',
  stop: 'Stop import',

  /* What every import shares. */
  source: 'Import from',
  attachments: 'Bring attachments',
  attachmentsHint: 'Off is faster. Files are named instead.',
  goOn: 'Go on',
  goOnHint: 'Enter the key again to go on where it stopped.',
  paused: 'Paused — choose the same file to go on.',

  /* Who's who: the source's people and who they are here. */
  whosWho: 'Who’s who',
  whosWhoHint: 'Choose who each person is here. Their tasks are assigned to them. Nobody is added to the workspace.',
  nobody: 'Nobody — keep the name',
  whoIs: (name: string) => `Who ${name} is here`,

  /* The report under a finished import. */
  broughtAll: (parts: string[]) => `Brought ${andList(parts, 'and')}.`,
  nTasks: (n: number) => `${count(n)} ${one(n) ? 'task' : 'tasks'}`,
  nComments: (n: number) => `${count(n)} ${one(n) ? 'comment' : 'comments'}`,
  nFiles: (n: number) => `${count(n)} ${one(n) ? 'file' : 'files'}`,
  nDocuments: (n: number) => `${count(n)} ${one(n) ? 'document' : 'documents'}`,
  nFolders: (n: number) => `${count(n)} ${one(n) ? 'folder' : 'folders'}`,
  leftBehind: 'Left behind:',
  filesBig: (n: number) => `${count(n)} ${one(n) ? 'file' : 'files'} over 10 MB`,
  filesWithheld: (n: number, from: string) => `${count(n)} ${one(n) ? 'file' : 'files'} ${from} didn’t give`,
  filesNamed: (n: number) => `${count(n)} ${one(n) ? 'file' : 'files'} named, not brought`,
  commentsCapped: (n: number) => `${count(n)} ${one(n) ? 'comment' : 'comments'} past what a task holds`,
  commentsOlder: (from: string) => `older comments ${from}’s export doesn’t hold`,
  flattened: (n: number) => `${count(n)} ${one(n) ? 'page' : 'pages'} deeper than four folders, in the fourth`,
  named: (n: number) => `${count(n)} ${one(n) ? 'task' : 'tasks'} with people kept as names`,
  numbersTaken: (numbers: string) => `tasks whose numbers a task here already had (${numbers})`,
  partsLeft: (n: number) => `${count(n)} ${one(n) ? 'subtask' : 'subtasks'} whose task didn’t come`,
  itemsPartial: (n: number, from: string) => `${count(n)} ${one(n) ? 'task' : 'tasks'} whose comments or files ${from} didn’t give`,
  someoneElses: 'Started by someone else',
  goOnFile: 'Choose the same file to go on.',
  several: (from: string) => `Several people can be on one task, as in ${from}.`,
})
