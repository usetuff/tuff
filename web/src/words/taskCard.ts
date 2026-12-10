import { say } from '../data/words.js'

/** A task's card in a message — `ui/TaskCard.tsx`. */
export const TASK_CARD = say('taskCard', 'TASK_CARD', {
  gone: 'This task was deleted or you don’t have access to it.',
  age: (n: number) => `${n}d`,
  created: (date: string) => `Created ${date}`,
  updated: (date: string) => `Updated ${date}`,
})
