import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { v7 as uuidv7 } from 'uuid'
import { asWorker, withActor, type Tx } from '../db.js'
import { allowIn, contextOf, type AuthContext } from '../auth/context.js'
import { publish } from '../realtime.js'
import { LINES } from '../notify.js'
import { languageOf } from '../words.js'
import { RichBody } from './body.js'
import { directGone, onlyKlipy, told, writeMessage } from './chat.js'
import { momentFor, readAsked } from './reminders.js'
import { forbidden, missing } from './objects.js'
import { pageSize, timeCursor } from './limits.js'

type Vars = { ctx: AuthContext }
export const scheduled = new Hono<{ Variables: Vars }>()

/**
 * Scheduled messages.
 *
 * A message written now that goes out at a moment its author chose. Its
 * author's alone until then: the table's policies are the author and the
 * workspace, so nothing here can read, move or send anybody else's. When
 * it goes it is written by `writeMessage`, the one send there is, as the
 * author — the room asked again of their own policies — and the row is
 * deleted in the same transaction, so it is sent once.
 */

/* Far more than anybody keeps waiting; few enough that the worker's pass
   cannot be held by one account. */
const WAITING_MOST = 100
/* Slack's own horizon is four months; a year is past anything a team
   plans a message for, and keeps a typo of a year from waiting a decade. */
const FURTHEST = '1 year'
/* A row that failed this many times is not sent and says so, so one bad
   row cannot take the worker's pass for ever. */
const TRIES = 5

type Row = {
  id: string
  conversation_id: string
  parent_id: string | null
  also_in_room: boolean
  body: Record<string, unknown>
  send_at: Date
  unsent: 'room' | 'thread' | 'error' | null
  created_at: Date
  updated_at: Date
}

const shape = (r: Row) => ({
  id: r.id,
  conversation_id: r.conversation_id,
  parent_id: r.parent_id,
  also_in_room: r.also_in_room,
  body: r.body,
  send_at: r.send_at.toISOString(),
  unsent: r.unsent,
  created_at: r.created_at.toISOString(),
  updated_at: r.updated_at.toISOString(),
})

const COLUMNS = (tx: Tx) => tx`id, conversation_id, parent_id, also_in_room, body, send_at, unsent, created_at, updated_at`

/** The author's other windows follow — the list over the line and the Chat page. */
const changed = (actorId: string, workspaceId: string, conversationId: string) =>
  publish(`actor:${actorId}`, 'scheduled', { conversation_id: conversationId, workspace_id: workspaceId }).catch(() => {})

/* An id that is not one is not there: 404 rather than the database's 500. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The moment in a body, as `PUT …/reminder` reads it: `at`, or a preset of the two a message offers. */
function askedIn(b: { at?: string | undefined; preset?: string | undefined }) {
  if (b.at !== undefined && b.preset !== undefined) return 'invalid' as const
  if (b.at !== undefined) return readAsked({ at: b.at })
  if (b.preset !== undefined) return readAsked({ preset: b.preset })
  return 'invalid' as const
}

/* Each sentence written out, so the French check finds each one. */
function timeRefused(c: Context, why: 'invalid' | 'unreadable' | 'past') {
  if (why === 'past') return c.json({ error: { code: 'invalid', message: 'That time has passed.' } }, 400)
  if (why === 'invalid') return c.json({ error: { code: 'invalid', message: 'Choose a time to send it.' } }, 400)
  return c.json({ error: { code: 'invalid', message: 'That isn’t a valid time.' } }, 400)
}

const Preset = z.enum(['tomorrow', 'next_week'])

scheduled.post('/conversations/:id/scheduled-messages', async (c) => {
  const ctx = c.get('ctx')
  const conversationId = c.req.param('id')
  if (!UUID.test(conversationId)) return c.json(missing, 404)
  const parsed = z
    .object({
      /* Chosen by the sender, as a message's is:
         the row it drew and the row stored are one row. */
      id: z.uuid().optional(),
      body: RichBody,
      parent_id: z.uuid().nullish(),
      also_in_room: z.boolean().optional(),
      at: z.string().max(40).optional(),
      preset: Preset.optional(),
    })
    .strict()
    .safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success || !onlyKlipy(parsed.data.body)) return c.json({ error: { code: 'invalid' } }, 400)
  const b = parsed.data
  const asked = askedIn(b)
  if (asked === 'invalid' || asked === 'unreadable') return timeRefused(c, asked)
  const id = b.id ?? uuidv7()

  let done
  try {
    done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
      /* The room, as the author may write in it — the policy `msg_write`
         asks — and a direct conversation with somebody still in it. */
      const [room] = await tx<{ project_id: string | null; ok: boolean; gone: boolean | null }[]>`
        select c.project_id, can_see_conversation(c.id) as ok,
               ${directGone(tx, ctx.actorId)} as gone
        from conversation c where c.id = ${conversationId} and c.deleted_at is null`
      if (!room?.ok) return 'missing' as const
      if (!allowIn(ctx, 'message.schedule', room.project_id)) return 'forbidden' as const
      if (room.gone) return 'gone' as const
      /* A reply answers a message at the head of a thread in this room. */
      if (b.parent_id) {
        const [p] = await tx`
          select 1 from message where id = ${b.parent_id} and conversation_id = ${conversationId}
            and parent_id is null and deleted_at is null`
        if (!p) return 'missing' as const
      }
      const when = await momentFor(tx, ctx.actorId, asked, FURTHEST)
      if (typeof when === 'string') return when
      const [n] = await tx<{ n: number }[]>`select count(*)::int as n from scheduled_message where actor_id = ${ctx.actorId}`
      if ((n?.n ?? 0) >= WAITING_MOST) return 'full' as const
      const [row] = await tx<Row[]>`
        insert into scheduled_message (id, workspace_id, conversation_id, actor_id, parent_id, also_in_room, body, send_at)
        values (${id}, ${ctx.workspaceId}, ${conversationId}, ${ctx.actorId}, ${b.parent_id ?? null},
                ${Boolean(b.parent_id && b.also_in_room)}, ${tx.json(b.body as never)}, ${when.at})
        returning ${COLUMNS(tx)}`
      return row!
    })
  } catch (e) {
    /* An id already taken — the one way a sender-chosen id fails. */
    if ((e as { code?: string }).code !== '23505') throw e
    return c.json({ error: { code: 'conflict', message: 'That id is taken' } }, 409)
  }
  if (done === 'missing') return c.json(missing, 404)
  if (done === 'forbidden') return c.json(forbidden, 403)
  if (done === 'gone') return c.json({ error: { code: 'gone', message: 'They’re no longer in this workspace.' } }, 409)
  if (done === 'past' || done === 'invalid') return timeRefused(c, done)
  if (done === 'full') {
    return c.json({ error: { code: 'invalid', message: 'You have too many scheduled messages. Send or delete some first.' } }, 400)
  }
  await changed(ctx.actorId, ctx.workspaceId, conversationId)
  return c.json({ scheduled_message: shape(done) }, 201)
})

/* Yours, soonest first — in one room, or all of them for the Chat page. */
scheduled.get('/scheduled-messages', async (c) => {
  const ctx = c.get('ctx')
  /* Seeing them is part of taking one back, which only narrows — so a
     session on a workspace's own domain still may (the weekly audit). */
  if (!allowIn(ctx, 'message.unschedule', null)) return c.json(forbidden, 403)
  const room = c.req.query('conversation_id') ?? null
  if (room !== null && !UUID.test(room)) return c.json({ error: { code: 'invalid' } }, 400)
  const raw = c.req.query('cursor')
  const after = raw ? timeCursor(raw) : null
  if (raw && (!after || !after.id)) return c.json({ error: { code: 'invalid' } }, 400)
  const limit = pageSize(c.req.query('limit'), 50, 100)
  const rows = await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) => tx<(Row & { at_key: string })[]>`
      select ${COLUMNS(tx)}, to_char(send_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at_key
      from scheduled_message
      where actor_id = ${ctx.actorId} and workspace_id = ${ctx.workspaceId}
        ${room ? tx`and conversation_id = ${room}` : tx``}
        ${after ? tx`and (send_at, id) > (${after.at}::text::timestamptz, ${after.id}::uuid)` : tx``}
      order by send_at, id
      limit ${limit + 1}`,
  )
  const more = rows.length > limit
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return c.json({ scheduled_messages: page.map(shape), next_cursor: more && last ? `${last.at_key}_${last.id}` : null })
})

scheduled.patch('/scheduled-messages/:id', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!UUID.test(id)) return c.json(missing, 404)
  const parsed = z
    .object({ body: RichBody.optional(), at: z.string().max(40).optional(), preset: Preset.optional() })
    .strict()
    .safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success || (parsed.data.body && !onlyKlipy(parsed.data.body))) return c.json({ error: { code: 'invalid' } }, 400)
  const b = parsed.data
  const moving = b.at !== undefined || b.preset !== undefined
  const asked = moving ? askedIn(b) : null
  if (asked === 'invalid' || asked === 'unreadable') return timeRefused(c, asked)
  if (!moving && !b.body) return c.json({ error: { code: 'invalid' } }, 400)

  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [had] = await tx<{ conversation_id: string; unsent: string | null; project_id: string | null; ok: boolean }[]>`
      select s.conversation_id, s.unsent, c.project_id, can_see_conversation(s.conversation_id) as ok
      from scheduled_message s left join conversation c on c.id = s.conversation_id
      where s.id = ${id} and s.actor_id = ${ctx.actorId}
      for update of s`
    if (!had) return 'missing' as const
    if (!allowIn(ctx, 'message.schedule', had.ok ? had.project_id : null)) return 'forbidden' as const
    /* A new time on one that was not sent puts it back to waiting — only
       where the room is theirs to write in again. */
    if (moving && !had.ok) return 'room' as const
    const when = asked ? await momentFor(tx, ctx.actorId, asked, FURTHEST) : null
    if (typeof when === 'string') return when
    const [row] = await tx<Row[]>`
      update scheduled_message set
        ${b.body ? tx`body = ${tx.json(b.body as never)},` : tx``}
        ${when ? tx`send_at = ${when.at}, unsent = null, attempts = 0, claimed_at = null,` : tx``}
        updated_at = now()
      where id = ${id} and actor_id = ${ctx.actorId}
      returning ${COLUMNS(tx)}`
    return row ?? ('missing' as const)
  })
  if (done === 'missing') return c.json(missing, 404)
  if (done === 'forbidden') return c.json(forbidden, 403)
  if (done === 'room') return c.json({ error: { code: 'unsent', reason: 'room', message: 'You can’t send messages in that room.' } }, 409)
  if (done === 'past' || done === 'invalid') return timeRefused(c, done)
  await changed(ctx.actorId, ctx.workspaceId, done.conversation_id)
  return c.json({ scheduled_message: shape(done) })
})

scheduled.delete('/scheduled-messages/:id', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!UUID.test(id)) return c.json(missing, 404)
  /* Taking one back: `message.unschedule`, open where setting one is not.
     Sending it now starts something, and stays `message.schedule`. */
  if (!allowIn(ctx, 'message.unschedule', null)) return c.json(forbidden, 403)
  const [gone] = await withActor(
    ctx.actorId,
    ctx.workspaceId,
    (tx) => tx<{ conversation_id: string }[]>`
      delete from scheduled_message where id = ${id} and actor_id = ${ctx.actorId} returning conversation_id`,
  )
  if (!gone) return c.json(missing, 404)
  await changed(ctx.actorId, ctx.workspaceId, gone.conversation_id)
  return c.json({ ok: true })
})

/* Sent now, as the worker would — the same function, at once. */
scheduled.post('/scheduled-messages/:id/send', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  if (!UUID.test(id)) return c.json(missing, 404)
  if (!allowIn(ctx, 'message.schedule', null)) return c.json(forbidden, 403)
  /* No tab: the window that pressed it has no row of it drawn in the room,
     so it reads the room again like everybody else. */
  const out = await sendScheduled(ctx, id, { tab: null, tell: false })
  if (out === 'missing') return c.json(missing, 404)
  if ('unsent' in out && out.unsent === 'thread') {
    return c.json({ error: { code: 'unsent', reason: 'thread', message: 'The message it replies to was deleted.' } }, 409)
  }
  if ('unsent' in out) return c.json({ error: { code: 'unsent', reason: 'room', message: 'You can’t send messages in that room.' } }, 409)
  return c.json({ id: out.sent }, 201)
})

/**
 * One scheduled message sent now, as its author — by the worker when its
 * moment comes, or by us pressing Send now. In one transaction:
 * the row locked, the room and the thread asked of our own
 * policies, the message written by `writeMessage` with a new id (so it
 * sorts where it was said, and its time is now), and the row deleted. A
 * row another pass sent or the author deleted meanwhile is `missing`.
 *
 * Not sendable, it is kept, marked with why, and — from the worker, where
 * nobody is watching — the author is told with a note that opens the Chat
 * page. The note names no room and no words.
 */
export async function sendScheduled(
  ctx: AuthContext,
  id: string,
  how: { tab: string | null; tell: boolean; due?: boolean },
): Promise<{ sent: string } | { unsent: 'room' | 'thread' } | 'missing'> {
  const out = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [row] = await tx<(Row & { ok: boolean })[]>`
      select ${COLUMNS(tx)}, can_see_conversation(conversation_id) as ok
      from scheduled_message
      where id = ${id} and actor_id = ${ctx.actorId} and unsent is null
        ${how.due ? tx`and send_at <= now()` : tx``}
      for update`
    /* From the worker, only if it is still due: moved to later between the
       claim and this lock, it waits for its new moment. Send now asks no
       time — it is the author saying now. */
    if (!row) return 'missing' as const
    let why: 'room' | 'thread' | null = row.ok ? null : 'room'
    if (!why && row.parent_id) {
      const [p] = await tx`
        select 1 from message where id = ${row.parent_id} and conversation_id = ${row.conversation_id} and deleted_at is null`
      if (!p) why = 'thread'
    }
    const messageId = uuidv7()
    if (!why) {
      const made = await writeMessage(tx, ctx, row.conversation_id, {
        id: messageId,
        body: row.body,
        parentId: row.parent_id,
        alsoInRoom: row.also_in_room,
      })
      if (!made || made === 'gone') why = 'room'
    }
    if (why) {
      await markUnsent(tx, ctx, id, why, how.tell)
      return { unsent: why, conversationId: row.conversation_id }
    }
    await tx`delete from scheduled_message where id = ${id}`
    return { sent: messageId, conversationId: row.conversation_id }
  })
  if (out === 'missing') return out
  await changed(ctx.actorId, ctx.workspaceId, out.conversationId)
  if ('unsent' in out) return { unsent: out.unsent }
  /* Round the room's socket and to everybody who can see it, as a send. */
  await told(ctx.actorId, ctx.workspaceId, out.conversationId, out.sent, how.tab).catch(() => {})
  return { sent: out.sent }
}

/** Kept, with why — and the author told, when nobody pressed anything. */
async function markUnsent(tx: Tx, ctx: AuthContext, id: string, why: 'room' | 'thread' | 'error', tell: boolean): Promise<void> {
  await tx`update scheduled_message set unsent = ${why} where id = ${id} and actor_id = ${ctx.actorId}`
  if (!tell) return
  const what = LINES(await languageOf(tx, ctx.actorId)).unsent
  /* About the author themselves: a note about a room they cannot see is
     neither listed nor counted, and the room is not theirs to be told of. */
  await tx`
    select notify_once(${uuidv7()}, ${ctx.workspaceId}, ${ctx.actorId}, 'unsent'::notify_reason,
                       'actor'::object_kind, ${ctx.actorId}, ${what}, now(), true, 'unsent', false)`
  await publish(
    `actor:${ctx.actorId}`,
    'notification',
    { reason: 'unsent', object_type: 'actor', object_id: ctx.actorId, workspace_id: ctx.workspaceId },
    tx,
  )
}

/**
 * The worker's pass.
 * Claimed first (`claim_scheduled_messages`: marked, and not given out
 * again for a minute), then each sent as its author. One that throws is
 * left to be claimed again, until its fifth try, when it is kept as not
 * sent and its author told.
 */
export async function sendScheduledDue(limit = 100): Promise<number> {
  const due = await asWorker(
    (tx) => tx<{ id: string; workspace_id: string; actor_id: string; attempts: number }[]>`
      select id, workspace_id, actor_id, attempts from claim_scheduled_messages(${limit})`,
  )
  let sent = 0
  for (const d of due) {
    const ctx = await contextOf(d.actor_id, d.workspace_id).catch(() => null)
    /* Out of the workspace: leaving takes the row (migration 336). */
    if (!ctx) continue
    try {
      const out = await sendScheduled(ctx, d.id, { tab: null, tell: true, due: true })
      if (out !== 'missing' && 'sent' in out) sent += 1
    } catch (e) {
      console.error('worker: a scheduled message failed', e)
      if (d.attempts >= TRIES) {
        await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
          const [still] = await tx`select 1 from scheduled_message where id = ${d.id} and unsent is null for update`
          if (still) await markUnsent(tx, ctx, d.id, 'error', true)
        }).catch((e2) => console.error('worker: could not mark a scheduled message unsent', e2))
      }
    }
  }
  return sent
}
