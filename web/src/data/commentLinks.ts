/*
 * A link to a comment: the address of the
 * task, the document or the announcement it is on, and `#comment-<id>`
 * after it. Read and written here and nowhere else.
 */

/* The word in front keeps it from ever being a paragraph's anchor, which is
   at most 32 letters long (`isBlockId`); this is always 44. */
const SAID = /^comment-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

/** The comment an address points at, from its `#…`; null for none, or for anything that is not one. */
export function commentOfHash(hash: string): string | null {
  return SAID.exec(hash.startsWith('#') ? hash.slice(1) : hash)?.[1]?.toLowerCase() ?? null
}

/** What stands after the address of the thing a comment is on. */
export const hashOfComment = (id: string): string => `#comment-${id}`

/** A comment's address: the address of the thing it is on, whatever that ended with, and the comment. */
export function commentLink(href: string, id: string): string {
  const u = new URL(href)
  u.hash = hashOfComment(id)
  return u.href
}
