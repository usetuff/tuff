import { one, say } from '../data/words.js'

/** The windows a task, a project and an announcement are made in — `ui/New.tsx`. */
export const NEW = say('new', 'NEW', {
  projectName: 'Project name',
  waitingForUpload: 'Waiting for the upload to finish…',
  toCreate: '⌘↵ to create',
  /** What the pickers call the task: "Assignee of the new task". */
  theNewTask: 'the new task',
  taskTitle: 'Task title',
  noList: 'No list',
  noOne: 'No one',
  labels: (n: number) => (one(n) ? `${n} label` : `${n} labels`),
  dueOfNewTask: 'Due date of the new task',
  startOfNewTask: 'Start date of the new task',
  postTitle: 'Announcement title',
  writePost: 'Write your announcement…',
  /* The announcement's two ways out. Basecamp's
     "Post this message" and "Save as a draft", said short. */
  post: 'Post',
  saveDraft: 'Save draft',
  toPost: '⌘↵ to post',
  /* The switch beside Create that keeps the window open for the next
     task — Linear's words for it. */
  createMore: 'Create more',
  taskCreated: 'Task created',
  openIt: 'Open',
  /* The head's second half, which picks a template.
     "Template" and "modèle", as Asana and Notion say it. */
  startFrom: 'Start from a template',
  noTemplates: 'No templates yet',
  noTemplatesHint: 'Save a task as a template from its ⋯ menu.',
  templateOptions: (name: string) => `Options for ${name}`,
  templateName: 'Template name',
  rename: 'Rename',
  deleteTemplate: 'Delete template',
  /* Under the facts, when the template has subtasks: they are made with the task. */
  addsSubtasks: (n: number) => (one(n) ? 'Adds 1 subtask' : `Adds ${n} subtasks`),
})
