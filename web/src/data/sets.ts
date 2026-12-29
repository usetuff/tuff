import { onABoard } from './boardApi.js'
import { severalIn } from './several.js'

/*
 * Labels and people on a task, sent as what this press changed.
 *
 * Sent as the whole set, a press said "it carries these and no others" from
 * a screen that may be a moment behind: a label somebody else put on in that
 * moment was taken off by a person adding another. The server applies these
 * to what the task carries when they arrive.
 */

type Change = { add: string[]; remove: string[] }
const between = (was: readonly string[], to: readonly string[]): Change => ({
  add: to.filter((x) => !was.includes(x)),
  remove: was.filter((x) => !to.includes(x)),
})

/** The labels a press put on and took off, for `PATCH /tasks/:id`. */
export function labelsSent(was: readonly { id: string }[], to: readonly { id: string }[]) {
  const { add, remove } = between(
    was.map((l) => l.id),
    to.map((l) => l.id),
  )
  return { ...(add.length ? { labels_add: add } : {}), ...(remove.length ? { labels_remove: remove } : {}) }
}

/**
 * The people a press gave it to and took off it.
 *
 * Whole where the pick is the answer and not a change to it: a project whose
 * tasks have one person, where two people picking at once leave the later
 * pick, an order the additions at the end would not make, and a board shared
 * by its link, whose own route takes a set and nothing else.
 */
export function peopleSent(was: readonly string[], to: readonly string[], projectId: string | null | undefined) {
  const { add, remove } = between(was, to)
  const made = [...was.filter((x) => !remove.includes(x)), ...add]
  if (onABoard() || (to.length > 0 && !severalIn(projectId)) || made.join() !== to.join()) return { assignee_ids: [...to] }
  return { ...(add.length ? { assignee_ids_add: add } : {}), ...(remove.length ? { assignee_ids_remove: remove } : {}) }
}

/** Whether what is sent says who has it. */
export const saysWho = (sent: Record<string, unknown>): boolean =>
  'assignee_ids' in sent || 'assignee_ids_add' in sent || 'assignee_ids_remove' in sent
