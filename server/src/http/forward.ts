import { Hono } from 'hono'
import { z } from 'zod'
import { v7 as uuidv7 } from 'uuid'
import { withActor, type Tx } from '../db.js'
import { allowIn, type AuthContext } from '../auth/context.js'
import { fits, roomFor } from '../ceilings.js'
import { facedAs } from '../storage.js'
import { record } from './activity.js'
import { RichBody } from './body.js'
import { onlyKlipy, told, writeMessage } from './chat.js'
import { forbidden, missing } from './objects.js'

type Vars = { ctx: AuthContext }

/**
 * A message sent on to another room.
 *
 * What is kept on the row is the words as they stood, who said them and the
 * id of the message they came from. The room that message is in is never
 * written down: `forwardedOf` finds it for each reader through their own
 * policies, so a closed room's name has no way out from here.
 */
export const forward = new Hono<{ Variables: Vars }>()

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** What was forwarded, as the row holds it. */
export type Kept = { body: Record<string, unknown>; author_id: string | null; said_as: string | null; at: string }

/**
 * What message `m` forwards, as the reader may know it: a column of a
 * query over `message m`. The original is looked up under row-level
 * security, so where it is comes back null to whoever cannot open that
 * room — and to everybody once it was deleted, which reads the same.
 */
export const forwardedOf = (tx: Tx) => tx`
  case when m.forwarded is not null and m.deleted_at is null then (
    select json_build_object(
      'body', m.forwarded -> 'body',
      'at', m.forwarded ->> 'at',
      'author_id', fa.id,
      'author_name', coalesce(m.forwarded ->> 'said_as', fa.name),
      'author_avatar', fa.avatar_key,
      'from', (
        select json_build_object(
          'message_id', s.id, 'parent_id', s.parent_id, 'conversation_id', s.conversation_id,
          'channel', sc.channel or sc.project_id is not null,
          'name', case when sc.channel or sc.project_id is not null then coalesce(sc.name, 'main') end,
          'project_slug', sp.slug)
        from message s
        join conversation sc on sc.id = s.conversation_id and sc.deleted_at is null
        left join project sp on sp.id = sc.project_id
        where s.id = m.forwarded_from and s.deleted_at is null))
    from (select 1) one
    left join actor fa on fa.id = (m.forwarded ->> 'author_id')::uuid) end`

/** The same with its author's face signed, as a message's own is. */
export const forwardedSaid = (f: unknown) => (f ? facedAs(f as Record<string, unknown>, 'author_avatar', 'author_avatar_url') : null)

/** The projects every one of a room's people is on: what the room can name. */
export async function roomProjects(tx: Tx, room: string, projectId: string | null): Promise<string[]> {
  if (projectId) return [projectId]
  const rows = await tx<{ project_id: string }[]>`
    select pm.project_id from project_member pm
    join conversation_member cm on cm.actor_id = pm.actor_id
      and cm.conversation_id = ${room} and cm.deleted_at is null and cm.joined_at is not null
    where pm.deleted_at is null
    group by pm.project_id
    having count(distinct pm.actor_id) = (
      select count(*) from conversation_member
      where conversation_id = ${room} and deleted_at is null and joined_at is not null)`
  return rows.map((r) => r.project_id)
}

type Node = { type?: unknown; text?: unknown; marks?: unknown; attrs?: Record<string, unknown>; content?: unknown }
const isNode = (n: unknown): n is Node => Boolean(n) && typeof n === 'object'

function each(n: unknown, see: (n: Node) => void): void {
  if (!isNode(n)) return
  see(n)
  if (Array.isArray(n.content)) for (const k of n.content) each(k, see)
}

/** A body with each node as `how` says: itself, another, or null for gone. */
function through(n: unknown, how: (n: Node) => Node | null): unknown {
  if (!isNode(n)) return n
  const it = how(n)
  if (!it || !Array.isArray(it.content)) return it
  return { ...it, content: it.content.map((k) => through(k, how)).filter((k) => k !== null) }
}

/**
 * One of the product's own chat addresses — `/:ws/chat/:room/…`, or a
 * project's `/:ws/:project/messages/:room` — on any host or none, and a
 * conversation held beside a screen (`?beside=`). Read off the path and not
 * the host: a workspace has a domain of its own, a server somewhere else has
 * its, and a relative one has none.
 */
const ROOM_AT =
  /\/[^/?#\s]+\/(?:chat|[^/?#\s]+\/messages)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[?&#]beside=[0-9a-f]{8}-/i
const plain = (s: string): string => {
  let at = s
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(at)
      if (next === at) break
      at = next
    } catch {
      break
    }
  }
  return at
}

/**
 * A body with nothing in it that says which room it was said in: a link to a
 * message keeps its words and loses its address, such a link's card goes,
 * and an address typed out ends before the room. A quote writes one of these
 * itself (`web/src/ui/chat/quote.ts`), so an outsider would read the ids of
 * a room they are not in. `ids` are the source's own, taken out wherever
 * else they stand.
 */
export function roomless(body: unknown, ids: readonly string[]): unknown {
  const tells = (s: string) => {
    const at = plain(s).toLowerCase()
    return ROOM_AT.test(at) || ids.some((id) => at.includes(id))
  }
  const cut = (s: string) => {
    if (!tells(s)) return s
    let out = s
      .split(/(\s+)/)
      .map((w) => {
        if (!tells(w)) return w
        const at = plain(w)
        return at.replace(/(\/(?:chat|messages))\/[0-9a-f]{8}-[^\s<>"'’)\]]*/gi, '$1').replace(/([?&#])beside=[0-9a-f-]{36}/gi, '$1')
      })
      .join('')
    for (const id of ids) out = out.replace(new RegExp(id, 'gi'), '…')
    return out
  }
  const deep = (v: unknown): unknown => {
    if (typeof v === 'string') return cut(v)
    if (Array.isArray(v)) return v.map(deep)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)]))
    return v
  }
  return through(body, (n) => {
    if (n.type === 'preview' && tells(JSON.stringify(n.attrs ?? {}))) return null
    const marks = Array.isArray(n.marks)
      ? n.marks.filter((k: { type?: unknown; attrs?: unknown }) => !(k?.type === 'link' && tells(JSON.stringify(k.attrs ?? {}))))
      : null
    const { marks: _, ...rest } = n
    return {
      ...rest,
      ...(marks?.length ? { marks } : {}),
      ...(typeof n.text === 'string' ? { text: cut(n.text) } : {}),
      ...(n.attrs ? { attrs: deep(n.attrs) as Record<string, unknown> } : {}),
    }
  })
}

/**
 * What a message says for something made from it: the sender's own words,
 * then what they forwarded as a quote under the name of whoever said it. A
 * file, a GIF and a card stand after the quote, which holds words.
 */
export function quoted(body: unknown, forwarded: Kept, name: string | null): Record<string, unknown> {
  const own = isNode(body) && Array.isArray(body.content) ? body.content : []
  const theirs = Array.isArray(forwarded.body.content) ? (forwarded.body.content as Node[]) : []
  const thing = (n: Node) => n?.type === 'attachment' || n?.type === 'gif' || n?.type === 'preview'
  return {
    type: 'doc',
    content: [
      ...own,
      {
        type: 'blockquote',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: name || 'Somebody', marks: [{ type: 'bold' }] }] },
          ...theirs.filter((n) => !thing(n)),
        ],
      },
      ...theirs.filter(thing),
    ],
  }
}

const idOf = (v: unknown): string | null => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null)

forward.post('/messages/:id/forward', async (c) => {
  const ctx = c.get('ctx')
  const from = c.req.param('id')
  if (!UUID.test(from)) return c.json(missing, 404)
  /* Before anything is looked up, so a token learns nothing of either room. */
  if (!allowIn(ctx, 'message.forward', null)) return c.json(forbidden, 403)
  const parsed = z
    .object({
      conversation_id: z.uuid(),
      /** The sender's own, as a message's is. */
      id: z.uuid().optional(),
      note: RichBody.optional(),
    })
    .strict()
    .safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success || (parsed.data.note && !onlyKlipy(parsed.data.note))) return c.json({ error: { code: 'invalid' } }, 400)
  const to = parsed.data.conversation_id
  const id = parsed.data.id ?? uuidv7()

  let done: 'ok' | 'missing' | 'gone' | 'empty' | 'full'
  try {
    done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
      /* Both as the person's own policies show them: a message in a room they
         are not in and a room they cannot write in are not there. */
      const [m] = await tx<
        {
          id: string
          conversation_id: string
          parent_id: string | null
          body: Record<string, unknown>
          author_id: string
          said_as: string | null
          at: string
          forwarded: Kept | null
          forwarded_from: string | null
        }[]
      >`
        select m.id, m.conversation_id, m.parent_id, m.body, m.author_id, m.said_as, m.forwarded, m.forwarded_from,
               to_char(m.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at
        from message m join conversation cv on cv.id = m.conversation_id and cv.deleted_at is null
        where m.id = ${from} and m.deleted_at is null`
      const [room] = await tx<{ project_id: string | null; chosen: boolean }[]>`
        select project_id, chosen or project_id is null as chosen from conversation
        where id = ${to} and deleted_at is null and can_see_conversation(id)`
      if (!m || !room) return 'missing' as const

      /* A forward passed on is what it forwarded: who said it first said it. */
      const kept: Kept = m.forwarded ?? { body: m.body, author_id: m.said_as === null ? m.author_id : null, said_as: m.said_as, at: m.at }
      const origin = m.forwarded_from ?? m.id

      const files = new Set<string>()
      const named = new Set<string>()
      each(kept.body, (n) => {
        const file = idOf(n.attrs?.fileId)
        if (file) files.add(file)
        const ref = n.type === 'taskref' || n.type === 'docref' ? idOf(n.attrs?.id) : null
        if (ref) named.add(ref)
      })

      /*
       * The files that are this message's own: put there by it, or sent into
       * its room by whoever wrote it. And of those, uploads the person can
       * open, and none that a document holds, whose picture is read by
       * whoever reads the document.
       *
       * Being named in the body is not enough, and neither is the forwarder
       * being able to open it. An id can be written into a body by somebody
       * who may not open the file, and a colleague who may would then carry
       * a copy out to them.
       */
      const mine = files.size
        ? await tx<{ id: string; size: string | null }[]>`
            select id, size_bytes as size from file
            where id = any(${[...files]}::uuid[]) and deleted_at is null and storage_key is not null
              and uploaded_at is not null and body is null and held_by is null
              and ((origin_type = 'message' and origin_id = ${m.id})
                   or (conversation_id = ${m.conversation_id} and author_id = ${m.author_id}))`
        : []
      const swap = new Map(mine.map((f) => [f.id, uuidv7()]))
      const weight = mine.reduce((sum, f) => sum + Number(f.size ?? 0), 0)
      if (weight > 0 && !((await fits(tx, ctx.workspaceId, weight)) && (await roomFor(tx, ctx.workspaceId, weight)))) return 'full' as const

      /* The tasks and documents the other room could have named itself. A
         chip carries a title, and a title of a project its people are not on
         would be read by all of them. */
      const projects = named.size ? await roomProjects(tx, to, room.project_id) : []
      const open = new Set(
        named.size && projects.length
          ? (
              await tx<{ id: string }[]>`
                select id from task where id = any(${[...named]}::uuid[]) and project_id = any(${projects}::uuid[]) and deleted_at is null
                union all
                select id from file where id = any(${[...named]}::uuid[]) and project_id = any(${projects}::uuid[])
                  and conversation_id is null and audience = 'project' and deleted_at is null`
            ).map((r) => r.id)
          : [],
      )
      /* To another room, without the addresses that say which one this was. */
      const bare =
        to === m.conversation_id
          ? kept.body
          : roomless(
              kept.body,
              [m.conversation_id, m.id, m.parent_id, m.forwarded_from].filter((x): x is string => x !== null),
            )
      const body = through(bare, (n) => {
        if (typeof n.attrs?.fileId === 'string') {
          const copy = swap.get(n.attrs.fileId.toLowerCase())
          return copy ? { ...n, attrs: { ...n.attrs, fileId: copy } } : null
        }
        const ref = idOf(n.attrs?.id) ?? ''
        if (n.type === 'taskref' && !open.has(ref)) {
          const { key, number } = n.attrs ?? {}
          return { type: 'text', text: `${typeof key === 'string' && key ? `${key}-` : '#'}${typeof number === 'number' ? number : ''}` }
        }
        if (n.type === 'docref' && !open.has(ref)) return { type: 'docref', attrs: { id: ref } }
        return n
      }) as Record<string, unknown>

      let says = false
      each(body, (n) => {
        if ((n.type === 'text' && String(n.text ?? '').trim()) || (n.type !== 'text' && n.attrs && Object.keys(n.attrs).length > 0))
          says = true
      })
      if (!says) return 'empty' as const

      const wrote = await writeMessage(tx, ctx, to, {
        id,
        body: parsed.data.note ?? { type: 'doc', content: [] },
        parentId: null,
        alsoInRoom: false,
        forwarded: { kept: { ...kept, body }, from: origin },
      })
      if (!wrote) return 'missing' as const
      if (wrote === 'gone') return 'gone' as const

      /* The files, as rows of this room over the same bytes: the clear-out
         takes bytes only when no row names them. The original's row and its
         rights are not touched. */
      for (const [old, fresh] of swap) {
        await tx`
          insert into file (id, workspace_id, project_id, conversation_id, author_id, name, storage_key, content_type, size_bytes,
                            uploaded_at, checksum, display_key, display_bytes, pixel_width, pixel_height, origin_type, origin_id)
          select ${fresh}, workspace_id, ${room.project_id}, ${to}, ${ctx.actorId}, name, storage_key, content_type, size_bytes,
                 now(), checksum, display_key, display_bytes, pixel_width, pixel_height, 'message', ${id}
          from file where id = ${old}`
        if (room.project_id && !room.chosen)
          await record(tx, ctx, 'file.upload', { projectId: room.project_id, objectType: 'file', objectId: fresh })
      }
      return 'ok' as const
    })
  } catch (e) {
    /* An id already taken — the one way a sender-chosen id fails. */
    if ((e as { code?: string }).code !== '23505') throw e
    return c.json({ error: { code: 'conflict', message: 'That id is taken' } }, 409)
  }
  if (done === 'missing') return c.json(missing, 404)
  if (done === 'gone') return c.json({ error: { code: 'gone', message: 'They’re no longer in this workspace.' } }, 409)
  if (done === 'empty') return c.json({ error: { code: 'invalid', message: 'There is nothing left in this message to forward.' } }, 400)
  if (done === 'full') return c.json({ error: { code: 'limit', message: 'This workspace is out of storage.' } }, 413)
  await told(ctx.actorId, ctx.workspaceId, to, id, ctx.tab ?? null)
  return c.json({ id, conversation_id: to }, 201)
})
