import { recall, remember } from './memory.js'

/*
 * The long comments and descriptions opened whole on this device —
 * `docs/specs/comments.md`, "A long one folds". One answer for all of them,
 * the last few hundred, newest last: a view, never sent to the server.
 */
const KEY = 'opened-whole'
const MOST = 300

export const isOpened = (id: string): boolean => recall<string[]>(KEY)?.includes(id) ?? false

export function setOpened(id: string, on: boolean): void {
  const rest = (recall<string[]>(KEY) ?? []).filter((x) => x !== id)
  remember(KEY, on ? [...rest, id].slice(-MOST) : rest)
}
