import { Hono } from 'hono'
import { z } from 'zod'
import { withActor, type Tx } from '../db.js'
import type { AuthContext } from '../auth/context.js'
import { missing } from './objects.js'
import { publish, publishMany } from '../realtime.js'
import { AN_ID, pageSize, timeCursor } from './limits.js'
import { asSaid, MESSAGE_BYTES_MOST, messagesById } from './chat.js'

type Vars = { ctx: AuthContext }

/**
 * My threads in one list.
 *
 * What is in it is the database's: `thread_follow` is written by a trigger
 * as an answer is, and its policy shows a person their own rows in the rooms
 * they can see now. Nothing here decides either.
 */
export const threads = new Hono<{ Variables: Vars }>()

/** How many of a thread's answers the list draws. */
const LATEST = 3

/** Threads with an answer not read yet, counted to a hundred and no further. */
async function unreadThreads(tx: Tx, ctx: AuthContext): Promise<number> {
  const [r] = await tx<{ n: number }[]>`
    select count(*)::int as n from (
      select 1 from thread_follow
      where actor_id = ${ctx.actorId} and workspace_id = ${ctx.workspaceId}
        and unfollowed_at is null and last_reply_at > read_at
      limit 100) x`
  return r?.n ?? 0
}

threads.get('/threads', async (c) => {
  const ctx = c.get('ctx')
  const limit = pageSize(c.req.query('limit'), 20, 50)
  const raw = c.req.query('cursor')
  const from = raw === undefined ? null : timeCursor(raw)
  if (raw !== undefined && !from?.id) return c.json({ error: { code: 'invalid' } }, 400)
  const answer = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const page = await tx<
      {
        head_id: string
        conversation_id: string
        last_reply_at: string
        read_at: string
        at_key: string
        unread: number
        latest: string[]
        weight: number
      }[]
    >`
      with page as materialized (
        select f.head_id, f.conversation_id, f.last_reply_at, f.read_at from thread_follow f
        where f.actor_id = ${ctx.actorId} and f.workspace_id = ${ctx.workspaceId}
          and f.unfollowed_at is null and f.last_reply_at is not null
          ${from?.id ? tx`and (f.last_reply_at, f.head_id) < (${from.at}::text::timestamptz, ${from.id}::uuid)` : tx``}
        order by f.last_reply_at desc, f.head_id desc
        limit ${limit + 1}
      )
      select p.*,
             to_char(p.last_reply_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at_key,
             coalesce(l.unread, 0) as unread,
             coalesce(l.ids, '{}') as latest,
             (coalesce(l.weight, 0) + coalesce((select octet_length(message_whole(h.body, h.forwarded)::text) from message h where h.id = p.head_id), 0))::int as weight
      from page p
      left join lateral (
        /* One walk back along the thread's own index, for its last answers
           and for how many are new, to a hundred: asked apart, the rooms
           somebody can see are worked out once more for the second. */
        select array_agg(x.id order by x.created_at, x.id) filter (where x.n <= ${LATEST}) as ids,
               sum(x.weight) as weight,
               (count(*) filter (where x.created_at > p.read_at and x.author_id <> ${ctx.actorId}))::int as unread
        from (select y.*, case when y.n <= ${LATEST} then octet_length(y.body::text) else 0 end as weight
              from (select r.id, r.created_at, r.author_id, r.body,
                           row_number() over (order by r.created_at desc, r.id desc) as n
                    from message r
                    where r.parent_id = p.head_id and r.deleted_at is null
                    order by r.created_at desc, r.id desc limit 100) y) x) l on true
      order by p.last_reply_at desc, p.head_id desc`
    /* No more than a room's page carries, and at least one thread. */
    let weight = 0
    const kept = page.slice(0, limit).filter((p, i) => {
      weight += Number(p.weight)
      return i === 0 || weight <= MESSAGE_BYTES_MOST
    })
    const more = kept.length < page.length
    const said = new Map(
      asSaid(
        ctx,
        await messagesById(
          tx,
          ctx.actorId,
          kept.flatMap((p) => [p.head_id, ...p.latest]),
        ),
      ).map((m) => [String((m as { id?: unknown }).id), m]),
    )
    const last = kept[kept.length - 1]
    return {
      threads: kept
        .filter((p) => said.has(p.head_id))
        .map((p) => ({
          id: p.head_id,
          conversation_id: p.conversation_id,
          head: said.get(p.head_id),
          latest: p.latest.map((id) => said.get(id)).filter(Boolean),
          unread: p.unread,
          /* To the microsecond: it is sent back as what was read up to. */
          last_reply_at: p.at_key,
        })),
      next_cursor: more && last ? `${last.at_key}_${last.head_id}` : null,
      unread: await unreadThreads(tx, ctx),
    }
  })
  return c.json(answer)
})

threads.get('/threads/unread', async (c) => {
  const ctx = c.get('ctx')
  return c.json({ unread: await withActor(ctx.actorId, ctx.workspaceId, (tx) => unreadThreads(tx, ctx)) })
})

/** Their other windows, and this one's badge, read the list again. */
const mine = (ctx: AuthContext, id?: string) =>
  publish(`actor:${ctx.actorId}`, 'thread', { workspace_id: ctx.workspaceId, ...(id ? { id } : {}) })

/* A moment somebody read up to. One of whole milliseconds, which is how a
   room's messages say theirs, is all of that millisecond: the answer it
   names stands somewhere inside it. */
const UpTo = z.iso
  .datetime({ offset: true })
  .transform((at) => at.replace(/T(\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?(?=[Z+-])/, (_, t, ms) => `T${t}.${(ms ?? '').padEnd(3, '0')}999`))

/*
 * Read: up to the last answer the reader was shown, and no further. One that
 * came between the page and this is still new. A thread the reader does not
 * follow, or cannot see, is passed over — the list can be a moment out of
 * date. Through a token nothing moves: a tool reading is not the person.
 */
threads.post('/threads/read', async (c) => {
  const ctx = c.get('ctx')
  const body = z
    .union([
      z.object({
        threads: z
          .array(z.object({ id: z.uuid(), last_reply_at: UpTo }))
          .min(1)
          .max(100),
      }),
      z.object({ all: z.literal(true), up_to: UpTo }),
    ])
    .safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  if (ctx.viaMcp) return c.json({ ok: true })
  const said = body.data
  const moved = await withActor(ctx.actorId, ctx.workspaceId, (tx) =>
    'all' in said
      ? tx`
      update thread_follow set read_at = least(${said.up_to}::text::timestamptz, last_reply_at)
      where actor_id = ${ctx.actorId} and workspace_id = ${ctx.workspaceId}
        and unfollowed_at is null and last_reply_at > read_at and read_at < ${said.up_to}::text::timestamptz
      returning head_id`
      : tx`
      update thread_follow f set read_at = least(s.at, f.last_reply_at)
      from (select unnest(${said.threads.map((t) => t.id)}::uuid[]) as id,
                   unnest(${said.threads.map((t) => t.last_reply_at)}::text[])::timestamptz as at) s
      where f.head_id = s.id and f.actor_id = ${ctx.actorId} and f.workspace_id = ${ctx.workspaceId}
        and f.unfollowed_at is null and f.last_reply_at > f.read_at and f.read_at < s.at
      returning f.head_id`,
  )
  if (moved.length) await mine(ctx)
  return c.json({ ok: true })
})

/* Following a thread, and stopping — the task's two endpoints, on the
   message it hangs off: idempotent, the reader's own row and nobody else's. */
threads.post('/messages/:id/subscription', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!AN_ID.test(id)) return c.json(missing, 404)
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [head] = await tx<{ conversation_id: string }[]>`
      select conversation_id from message where id = ${id} and parent_id is null and deleted_at is null`
    if (!head) return false
    await tx`
      insert into thread_follow (workspace_id, head_id, actor_id, conversation_id, last_reply_at)
      values (${ctx.workspaceId}, ${id}, ${ctx.actorId}, ${head.conversation_id},
              (select max(r.created_at) from message r where r.parent_id = ${id} and r.deleted_at is null))
      on conflict (head_id, actor_id) do update set unfollowed_at = null`
    return true
  })
  if (!done) return c.json(missing, 404)
  await mine(ctx, id)
  return c.json({ ok: true })
})

threads.delete('/messages/:id/subscription', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!AN_ID.test(id)) return c.json({ ok: true })
  await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) => tx`
      update thread_follow set unfollowed_at = now()
      where head_id = ${id} and actor_id = ${ctx.actorId} and unfollowed_at is null`,
  )
  await mine(ctx, id)
  return c.json({ ok: true })
})

/**
 * An answer said to the people whose list it moves, its writer's other
 * windows among them. Nothing for a message that is not an answer.
 */
export async function threadTold(actorId: string, workspaceId: string, message: string): Promise<void> {
  const heard = await withActor(
    actorId,
    workspaceId,
    (tx) => tx<{ head_id: string; actor_id: string }[]>`select * from thread_heard(${message})`,
  )
  if (!heard.length) return
  await publishMany(
    heard.map((h) => `actor:${h.actor_id}`),
    'thread',
    { workspace_id: workspaceId, id: heard[0]!.head_id },
  )
}
