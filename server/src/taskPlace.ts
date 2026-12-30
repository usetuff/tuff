/**
 * Where a task goes in its list, past the ones pinned at its head.
 *
 * A pinned task holds a key below every task that is not, so every client,
 * page and cursor that reads a list by `sort_key` has the pinned ones first
 * without knowing there is such a thing. What keeps that true is here: the
 * top of a list is under its pinned tasks, for everything that puts a task
 * there.
 */
import { generateKeyBetween } from 'fractional-indexing'
import type { Tx } from './db.js'

type Where = { project: string; list: string | null | undefined; except?: string | null | undefined }

const among = (tx: Tx, w: Where) => tx`
  project_id = ${w.project} and list_id is not distinct from ${w.list ?? null} and parent_id is null and deleted_at is null
  ${w.except ? tx`and id <> ${w.except}` : tx``}`

/** The key of the last pinned task in a list, or null when none is. */
export async function lastPinned(tx: Tx, w: Where): Promise<string | null> {
  const [r] = await tx<{ sort_key: string }[]>`
    select sort_key from task where ${among(tx, w)} and pinned_at is not null order by sort_key desc limit 1`
  return r?.sort_key ?? null
}

/** A key right after `key` in a list, or at its very head for null. */
export async function keyBelow(tx: Tx, w: Where, key: string | null): Promise<string> {
  const [next] = await tx<{ sort_key: string }[]>`
    select sort_key from task where ${among(tx, w)} ${key === null ? tx`` : tx`and sort_key > ${key}`} order by sort_key limit 1`
  return generateKeyBetween(key, next?.sort_key ?? null)
}

/** The top of a list, where a new task goes: under what is pinned there. */
export const topKey = async (tx: Tx, w: Where): Promise<string> => keyBelow(tx, w, await lastPinned(tx, w))

/**
 * Where a drop lands: under the task it was dropped after, kept to its own
 * side of the last pinned one — a pinned task stays among the pinned, any
 * other below them.
 */
export async function dropKey(tx: Tx, w: Where, after: string | null, pinned: boolean): Promise<string> {
  const last = await lastPinned(tx, w)
  const past = last !== null && (after === null || after < last)
  if (pinned) return keyBelow(tx, w, past ? after : last)
  return keyBelow(tx, w, past ? last : after)
}
