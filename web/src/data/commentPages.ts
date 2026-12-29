import type { CommentOnObject } from '@tracker/shared-schema'

/*
 * A comment a link points at, read from before the ones an answer carries.
 */

/** Whose comments: the word they are asked for by. */
export type CommentsOf = 'tasks' | 'posts' | 'files'
const KIND: Record<CommentsOf, string> = { tasks: 'task', posts: 'post', files: 'file' }

/**
 * What a screen keeps about the comment its address points at: which one,
 * and the last answer of the server's — the comments it gave, and which one
 * it was asked to have among them. The list itself, so the screen can tell
 * the server's answer from what it drew out of memory: a comment said since
 * is in one and not in the other.
 */
export type Pointed = {
  want: string | null
  read: { comments: readonly CommentOnObject[]; earlier: boolean; sought: string | null } | null
}

/** What it keeps before it has read anything. */
export const notPointed = (): Pointed => ({ want: null, read: null })

type Answer = { comments: CommentOnObject[]; comments_earlier?: string | null }
type Ask = <T>(path: string) => Promise<T>

/** How many pages back a link is followed: two hundred comments each. */
const PAGES_MOST = 25

/**
 * A read of the thing, with the comments before the ones it carried, as far
 * back as the one its address points at and the one that answers — the
 * newest two hundred come with the thing.
 *
 * Every read goes through here, the first and each one after it, so a
 * comment reached this way is not dropped from the screen by the next. A
 * comment that is among the ones carried asks for nothing. One that is not
 * is asked about first, so a deleted one is one question and not every page
 * there is. A question that fails leaves the thing as it was read: it opens,
 * without the comment.
 */
export async function readBackTo<R extends Answer>(pointed: Pointed, of: CommentsOf, id: string, answer: R, ask: Ask): Promise<R> {
  const want = pointed.want
  let out = answer
  if (want && answer.comments_earlier) {
    try {
      out = await back(want, of, id, answer, answer.comments_earlier, ask)
    } catch {
      // As it was read.
    }
  }
  pointed.read = { comments: out.comments, earlier: Boolean(out.comments_earlier), sought: want }
  return out
}

async function back<R extends Answer>(want: string, of: CommentsOf, id: string, answer: R, from: string, ask: Ask): Promise<R> {
  let comments = answer.comments
  let before: string | null = from
  let pages = PAGES_MOST
  const has = (one: string) => comments.some((c) => c.id === one)
  /* The comment itself; once it is here, the one it answers, whose thread it is drawn in. */
  const missing = () => {
    const it = comments.find((c) => c.id === want)
    if (!it) return want
    return it.parent_id && !has(it.parent_id) ? it.parent_id : null
  }
  for (let next = missing(); next && before && pages > 0 && (await isOn(ask, next, KIND[of], id)); next = missing()) {
    do {
      const older: { comments: CommentOnObject[]; next_cursor?: string | null } = await ask(
        `/${of}/${id}/comments?before=${encodeURIComponent(before)}`,
      )
      comments = [...older.comments, ...comments]
      before = older.next_cursor ?? null
      pages--
    } while (before && pages > 0 && !has(next))
  }
  return comments === answer.comments || !has(want) ? answer : { ...answer, comments, comments_earlier: before }
}

/** Whether a comment is still there, and on this thing: the server's answer, asked as the reader. A refusal is a no. */
async function isOn(ask: Ask, comment: string, kind: string, id: string): Promise<boolean> {
  const { comment: c } = await ask<{ comment: { object_type: string; object_id: string } }>(`/comments/${comment}`)
  return c.object_type === kind && c.object_id === id
}
