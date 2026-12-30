import { Hono } from 'hono'
import { addresses } from '@tracker/shared-schema'
import { withActor } from '../db.js'
import type { AuthContext } from '../auth/context.js'
import { facedAs } from '../storage.js'
import { thumbFor } from './files.js'
import { pageSize, timeCursor } from './limits.js'
import { missing } from './objects.js'

type Vars = { ctx: AuthContext }
export const shared = new Hono<{ Variables: Vars }>()

const KINDS = ['media', 'files', 'links'] as const
type Kind = (typeof KINDS)[number]
const AN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Node = {
  type?: unknown
  text?: unknown
  attrs?: Record<string, unknown>
  marks?: { type?: unknown; attrs?: Record<string, unknown> }[]
  content?: unknown
}

/**
 * The addresses a message says, in the order it says them, each once.
 *
 * A link put on words, a link's card, and an address written as words,
 * found by the one rule every client links by (`addresses()`,
 * `docs/specs/rich-text.md`). Not what is in code, which is never made a
 * link, and not what is in a quote: a quote carries somebody else's words,
 * whose links were shared in the message it quotes — and its own *View
 * message* link is this product's, not something shared.
 */
export function linksOf(body: unknown): { url: string; title: string | null }[] {
  const found = new Map<string, { url: string; title: string | null }>()
  const add = (url: string, title: string | null) => {
    if (!/^https?:\/\//i.test(url) || url.length > 2048) return
    const had = found.get(url)
    if (!had) found.set(url, { url, title: title && title !== url ? title.slice(0, 300) : null })
    else if (!had.title && title && title !== url) had.title = title.slice(0, 300)
  }
  const walk = (n: unknown, depth: number) => {
    if (!n || typeof n !== 'object' || depth > 64) return
    const node = n as Node
    if (node.type === 'blockquote' || node.type === 'codeBlock') return
    if (node.type === 'preview' && typeof node.attrs?.url === 'string') {
      add(node.attrs.url, typeof node.attrs.title === 'string' ? node.attrs.title : null)
    }
    if (node.type === 'text' && typeof node.text === 'string') {
      const marks = Array.isArray(node.marks) ? node.marks : []
      const link = marks.find((m) => m?.type === 'link')
      if (link && typeof link.attrs?.href === 'string') add(link.attrs.href, node.text.trim() || null)
      else if (!marks.some((m) => m?.type === 'code')) for (const a of addresses(node.text)) add(a.href, null)
    }
    if (Array.isArray(node.content)) for (const c of node.content) walk(c, depth + 1)
  }
  walk(body, 0)
  return [...found.values()]
}

/*
 * What was shared in a room: its pictures and videos, its other files, and
 * the addresses said in it.
 *
 * Newest first, by cursor, a page read from the head of an index in that
 * order (migration 352). The room is asked for first under its own read
 * policy, as its history is: a room this reader cannot see — another
 * workspace's, a channel of chosen people they are not among, a project
 * they are off — is 404, the same as a room that is not there. Every row
 * after that is read under the message's and the file's own policies too,
 * so the panel never holds anything the history would not draw.
 */
shared.get('/conversations/:id/shared', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  const kind = (c.req.query('kind') ?? 'media') as Kind
  if (!KINDS.includes(kind)) return c.json({ error: { code: 'invalid' } }, 400)
  const limit = pageSize(c.req.query('limit'), 50, 100)
  const raw = c.req.query('cursor')
  const from = raw === undefined ? null : timeCursor(raw)
  if (raw !== undefined && !from?.id) return c.json({ error: { code: 'invalid' } }, 400)
  if (!AN_ID.test(id)) return c.json(missing, 404)

  const answer = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [room] = await tx<{ id: string }[]>`
      select id from conversation where id = ${id} and workspace_id = ${ctx.workspaceId} and deleted_at is null`
    if (!room) return null

    const author = tx`
      case when m.said_as is null then m.author_id end as author_id,
      coalesce(m.said_as, a.name) as author_name,
      case when m.said_as is null then a.avatar_key end as author_avatar`

    if (kind !== 'links') {
      /* A file this room's message put here — `origin_type`, set only for
         what its writer sent into this room (`claimFiles`) — still there,
         with its message still there. A file somebody named that was
         somewhere first is that place's, not the room's. */
      const rows = await tx<
        (Record<string, unknown> & { storage_key: unknown; display_key: unknown; content_type: unknown; size_bytes: unknown })[]
      >`
        select f.id, f.name, f.content_type, f.size_bytes::float8 as size_bytes, f.pixel_width, f.pixel_height,
               f.storage_key, f.display_key, to_char(f.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at_key,
               m.id as message_id, m.parent_id, m.created_at, ${author}
        from file f
        join message m on m.id = f.origin_id and m.conversation_id = f.conversation_id and m.deleted_at is null
        join actor a on a.id = m.author_id
        where f.workspace_id = ${ctx.workspaceId} and f.conversation_id = ${id}
          and f.origin_type = 'message' and f.deleted_at is null
          and shown_as_media(f.content_type) = ${kind === 'media'}
          ${from ? tx`and (f.created_at, f.id) < (${from.at}::text::timestamptz, ${from.id}::uuid)` : tx``}
        order by f.created_at desc, f.id desc
        limit ${limit + 1}`
      const more = rows.length > limit
      const page = rows.slice(0, limit)
      const last = page[page.length - 1]
      return {
        items: page.map((r) => {
          const faced = facedAs(r, 'author_avatar', 'author_avatar_url')
          return {
            id: String(r.id),
            message_id: r.message_id,
            parent_id: r.parent_id ?? null,
            created_at: r.created_at,
            author_id: faced.author_id ?? null,
            author_name: faced.author_name,
            author_avatar_url: faced.author_avatar_url ?? null,
            file: {
              id: r.id,
              name: r.name,
              content_type: r.content_type ?? null,
              size_bytes: r.size_bytes ?? null,
              pixel_width: r.pixel_width ?? null,
              pixel_height: r.pixel_height ?? null,
              thumb_url: thumbFor(r, ctx.actorId),
            },
          }
        }),
        next_cursor: more && last ? `${String(last.at_key)}_${String(last.id)}` : null,
      }
    }

    /*
     * Links: the messages that may hold an address, newest first, through
     * the index of them (`may_hold_address`, migration 352); which
     * addresses each holds is read here, by the rule the screen links by.
     * One whose only address is in code holds none and is passed over —
     * read on, a few pages at most, so a page is not left short by them.
     */
    /* A page counts messages, not addresses: one message of five links is one. */
    const items: Record<string, unknown>[] = []
    let taken = 0
    let after = from
    let next: string | null = null
    for (let round = 0; round < 4 && taken < limit; round++) {
      const want = limit - taken
      const rows = await tx<Record<string, unknown>[]>`
        select m.id, m.parent_id, m.created_at, message_whole(m.body, m.forwarded) as body, to_char(m.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at_key, ${author}
        from (
          (select o.* from message o
           where o.workspace_id = ${ctx.workspaceId} and o.conversation_id = ${id}
             and o.deleted_at is null and may_hold_address(o.body)
             ${after ? tx`and (o.created_at, o.id) < (${after.at}::text::timestamptz, ${after.id}::uuid)` : tx``}
           order by o.created_at desc, o.id desc limit ${want + 1})
          union all
          /* And those whose address is in what they forward, by the index of
             the forwards: */
          (select f.* from message f
           where f.workspace_id = ${ctx.workspaceId} and f.conversation_id = ${id}
             and f.deleted_at is null and f.forwarded is not null
             and may_hold_address(f.forwarded -> 'body') and not may_hold_address(f.body)
             ${after ? tx`and (f.created_at, f.id) < (${after.at}::text::timestamptz, ${after.id}::uuid)` : tx``}
           order by f.created_at desc, f.id desc limit ${want + 1})
        ) m
        join actor a on a.id = m.author_id
        order by m.created_at desc, m.id desc
        limit ${want + 1}`
      const page = rows.slice(0, want)
      for (const r of page) {
        const links = linksOf(r.body)
        if (!links.length) continue
        taken++
        const faced = facedAs(r, 'author_avatar', 'author_avatar_url')
        links.forEach((l, n) =>
          items.push({
            id: `${String(r.id)}:${n}`,
            message_id: r.id,
            parent_id: r.parent_id ?? null,
            created_at: r.created_at,
            author_id: faced.author_id ?? null,
            author_name: faced.author_name,
            author_avatar_url: faced.author_avatar_url ?? null,
            link: l,
          }),
        )
      }
      const last = page[page.length - 1]
      next = rows.length > want && last ? `${String(last.at_key)}_${String(last.id)}` : null
      if (!next) break
      after = timeCursor(next)
    }
    return { items, next_cursor: next }
  })
  if (!answer) return c.json(missing, 404)
  return c.json(answer)
})
