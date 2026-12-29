import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBlockId } from '@tracker/shared-schema'
import type { CommentOnObject } from '@tracker/shared-schema'
import { anchorOfHash } from '../src/data/blockLinks.js'
import { commentLink, commentOfHash, hashOfComment } from '../src/data/commentLinks.js'
import { type Pointed, readBackTo } from '../src/data/commentPages.js'

/*
 * A link to a comment: its address read and
 * written, and the comment found when it is from before the ones a read
 * carries.
 */
;(globalThis as { location?: unknown }).location = new URL('https://usetuff.test/')
const { format, known, parse, placeLeft } = await import('../src/data/route.js')

const id = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`
const C = id(7)
const P = id(1)
known({ workspace: 'acme', projects: [{ id: P, slug: 'site' }] })

test('a comment’s address is the thing’s and the comment after it, whatever the thing’s ended with', () => {
  const at = 'https://usetuff.com/acme/site/tasks/41'
  assert.equal(commentLink(at, C), `${at}#comment-${C}`)
  assert.equal(commentLink(`${at}#comment-${id(8)}`, C), `${at}#comment-${C}`)
  assert.equal(commentLink('https://usetuff.com/acme/site/files/7#k3j9x2ab', C), `https://usetuff.com/acme/site/files/7#comment-${C}`)
  assert.equal(commentOfHash(new URL(commentLink(at, C)).hash), C)
})

test('an address’s #… is a comment only when it reads as one', () => {
  assert.equal(commentOfHash(`#comment-${C}`), C)
  assert.equal(commentOfHash(`comment-${C}`), C)
  assert.equal(commentOfHash(`#comment-${C.toUpperCase()}`), C)
  for (const no of [
    '',
    '#',
    '#comment-',
    '#comment-41',
    `#${C}`,
    `#comment-${C}x`,
    `#comment-${C}"]`,
    `#a-comment-${C}`,
    '#comment-%E0%A4%A',
    '#comment-pending:1766990000000',
  ])
    assert.equal(commentOfHash(no), null, no)
})

test('a comment is never taken for a paragraph, nor a paragraph for a comment', () => {
  assert.equal(anchorOfHash(hashOfComment(C)), null)
  assert.equal(isBlockId(hashOfComment(C).slice(1)), false)
  for (const block of ['k3j9x2ab', 'comment', 'comment-', 'comment-0190a000', `comment-${C}`.slice(0, 32)]) {
    assert.equal(isBlockId(block), true, block)
    assert.equal(commentOfHash(`#${block}`), null, block)
  }
})

test('the place is the same with a comment in the address and without one', () => {
  for (const path of ['/acme/site/tasks/41', '/acme/site/files/7', '/acme/site/posts/3', '/acme/site/tasks/41?view=board']) {
    const there = parse(path)
    assert.deepEqual(parse(`${path}#comment-${C}`), there)
    assert.equal(format(parse(`${path}#comment-${C}`)), format(there))
  }
})

test('where a thing was read to is answered once, to that thing, and the way back is kept', () => {
  const history = {
    state: { from: '/acme/site/tasks', place: { of: P, top: 480 } } as unknown,
    replaceState(next: unknown) {
      this.state = next
    },
  }
  ;(globalThis as { history?: unknown }).history = history
  assert.equal(placeLeft(C), null)
  assert.equal(placeLeft(P), 480)
  assert.deepEqual(history.state, { from: '/acme/site/tasks' })
  assert.equal(placeLeft(P), null)
  history.state = null
  assert.equal(placeLeft(P), null)
})

/* ------------------------------------------------- among the earlier ones */

const TASK = id(100)
const said = (n: number, parent: number | null = null) =>
  ({ id: id(n), parent_id: parent === null ? null : id(parent) }) as unknown as CommentOnObject

/** A task with `all` said on it, oldest first, `most` in an answer — the server's, and what it was asked. */
function server(all: CommentOnObject[], most: number, on: Record<string, { object_type: string; object_id: string }> = {}) {
  const asked: string[] = []
  const page = (end: number) => {
    const from = Math.max(0, end - most)
    return { comments: all.slice(from, end), cursor: from > 0 ? `c${from}` : null }
  }
  const first = page(all.length)
  const ask = async <T>(path: string): Promise<T> => {
    asked.push(path)
    const one = /^\/comments\/(.+)$/.exec(path)?.[1]
    if (one) {
      const comment = on[one] ?? (all.some((c) => c.id === one) ? { object_type: 'task', object_id: TASK } : null)
      if (!comment) throw new Error('404')
      return { comment } as T
    }
    const before = /^\/tasks\/[^/]+\/comments\?before=c(\d+)$/.exec(path)?.[1]
    if (!before) throw new Error(`not asked for here: ${path}`)
    const p = page(Number(before))
    return { comments: p.comments, next_cursor: p.cursor } as T
  }
  return { answer: { task: 'as read', comments: first.comments, comments_earlier: first.cursor }, ask, asked }
}
const looking = (n: number | null): Pointed => ({ want: n === null ? null : id(n), read: null })
const ids = (a: { comments: CommentOnObject[] }) => a.comments.map((c) => c.id)

test('a comment among the ones a read carries asks for nothing more', async () => {
  const s = server(
    [1, 2, 3, 4, 5].map((n) => said(n)),
    2,
  )
  for (const want of [null, 5]) {
    const pointed = looking(want)
    assert.equal(await readBackTo(pointed, 'tasks', TASK, s.answer, s.ask), s.answer)
    assert.equal(pointed.read?.comments, s.answer.comments)
    assert.equal(pointed.read?.sought, want === null ? null : id(want))
  }
  assert.deepEqual(s.asked, [])
})

test('an earlier one is read back to, and no further, with everything between', async () => {
  const s = server(
    [1, 2, 3, 4, 5, 6, 7, 8].map((n) => said(n)),
    2,
  )
  const pointed = looking(3)
  const out = await readBackTo(pointed, 'tasks', TASK, s.answer, s.ask)
  assert.deepEqual(ids(out), [3, 4, 5, 6, 7, 8].map(id))
  assert.equal(out.comments_earlier, 'c2')
  assert.equal(out.task, 'as read')
  assert.equal(pointed.read?.comments, out.comments)
  assert.equal(pointed.read?.earlier, true)
  assert.deepEqual(s.asked, [`/comments/${id(3)}`, `/tasks/${TASK}/comments?before=c6`, `/tasks/${TASK}/comments?before=c4`])
})

test('an answer is read back to with the comment it answers', async () => {
  const s = server([said(1), said(2), said(3), said(4, 1), said(5), said(6)], 2)
  assert.deepEqual(ids(await readBackTo(looking(4), 'tasks', TASK, s.answer, s.ask)), [1, 2, 3, 4, 5, 6].map(id))
  /* Carried by the read itself, and its thread still goes back for its head. */
  const late = server([said(1), said(2), said(3), said(4, 1)], 2)
  assert.deepEqual(ids(await readBackTo(looking(4), 'tasks', TASK, late.answer, late.ask)), [1, 2, 3, 4].map(id))
  /* Its head deleted: it stands on its own, and nothing is read back for it. */
  const alone = server([said(2), said(3), said(4, 1)], 2)
  assert.equal(await readBackTo(looking(4), 'tasks', TASK, alone.answer, alone.ask), alone.answer)
  assert.deepEqual(alone.asked, [`/comments/${id(1)}`])
})

test('one that is gone, or was said on something else, is one question and the read as it was', async () => {
  const s = server(
    [1, 2, 3, 4, 5].map((n) => said(n)),
    2,
    {
      [id(50)]: { object_type: 'task', object_id: id(101) },
      [id(51)]: { object_type: 'file', object_id: TASK },
    },
  )
  for (const want of [49, 50, 51]) {
    s.asked.length = 0
    const pointed = looking(want)
    assert.equal(await readBackTo(pointed, 'tasks', TASK, s.answer, s.ask), s.answer)
    assert.deepEqual(s.asked, [`/comments/${id(want)}`])
    assert.equal(pointed.read?.sought, id(want))
  }
})

test('a page that does not come leaves the thing as it was read', async () => {
  const s = server(
    [1, 2, 3, 4, 5, 6].map((n) => said(n)),
    2,
  )
  const ask = async <T>(path: string): Promise<T> => {
    if (path.endsWith('before=c2')) throw new Error('no answer')
    return s.ask<T>(path)
  }
  assert.equal(await readBackTo(looking(1), 'tasks', TASK, s.answer, ask), s.answer)
})
