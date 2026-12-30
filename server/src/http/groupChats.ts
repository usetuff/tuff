/**
 * A group chat's people and its name.
 *
 * Anybody in the group may, in person: it belongs to no project and has
 * nobody over it. What changed is a line in the chat (`room_notice`,
 * migration 550), which is how the others learn of it.
 */
import { Hono, type Context } from 'hono'
import { v7 as uuidv7 } from 'uuid'
import { z } from 'zod'
import { withActor, type Tx } from '../db.js'
import { publish, publishMany } from '../realtime.js'
import { allow, type AuthContext } from '../auth/context.js'
import { hears } from './chat.js'
import { forbidden, missing } from './objects.js'

type Vars = { ctx: AuthContext }
export const groupChats = new Hono<{ Variables: Vars }>()

/** The conversation as the reader may see it, held so its people change one press at a time. */
async function held(tx: Tx, id: string): Promise<{ channel: boolean; group: boolean } | null> {
  const [row] = await tx<{ channel: boolean }[]>`
    select channel from conversation where id = ${id} and deleted_at is null for update`
  if (!row) return null
  /* Asked once it is held: a statement of its own sees who came meanwhile. */
  const [g] = await tx<{ yes: boolean }[]>`select is_group_chat(${id}) as yes`
  return { channel: row.channel, group: Boolean(g?.yes) }
}

/** The line is in the chat: its window hears it, and so does every list the chat is in. */
export async function toldOfGroup(ctx: AuthContext, id: string, said: string, heard: readonly string[]): Promise<void> {
  await publish(`conversation:${id}`, 'message', { id: said, conversation_id: id, tab: ctx.tab ?? null, author_id: ctx.actorId })
  await publish(`conversation:${id}`, 'conversation', { id })
  /* `conversation` and not `message`: the rooms are read again, with who is
     in each, and nothing makes a sound. */
  await publishMany(
    [...new Set([...heard, ctx.actorId])].map((a) => `actor:${a}`),
    'conversation',
    { id },
  )
}

const everybody = async (ctx: AuthContext, id: string) => (await hears(ctx.actorId, ctx.workspaceId, id)).map((h) => h.actor_id)

/**
 * Somebody in. They read everything said there before, which the screen says
 * before the press. A conversation of two takes nobody: what two people said
 * to each other is not a third's to read, and a group is started instead.
 */
groupChats.post('/conversations/:id/people', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  const body = z.object({ actor_ids: z.array(z.uuid()).min(1).max(100) }).safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const asked = [...new Set(body.data.actor_ids)]
  const said = uuidv7()
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const room = await held(tx, id)
    if (!room) return 'missing' as const
    if (room.channel || !allow(ctx, 'group.change')) return 'forbidden' as const
    if (!room.group) return 'pair' as const
    const inside = await tx<{ actor_id: string }[]>`
      select actor_id from membership
      where workspace_id = ${ctx.workspaceId} and deleted_at is null and joined_at is not null
        and actor_id = any(${asked}::uuid[])`
    if (inside.length !== asked.length) return 'missing' as const
    const come = (
      await tx<{ actor_id: string }[]>`
        select a as actor_id from unnest(${asked}::uuid[]) a
        where not exists (
          select 1 from conversation_member cm
          where cm.conversation_id = ${id} and cm.actor_id = a and cm.deleted_at is null and cm.joined_at is not null)`
    ).map((r) => r.actor_id)
    if (!come.length) return null
    /* Read up to a moment before now, so what is new to them is the line that
       says they were added and not a year of somebody else's talk. */
    await tx`
      update conversation_member set joined_at = now(), left_at = null, hidden_at = null, surfaced_at = now(),
        last_read_at = now() - interval '1 millisecond', updated_at = now()
      where conversation_id = ${id} and deleted_at is null and actor_id = any(${come}::uuid[])`
    await tx`
      insert into conversation_member (id, workspace_id, conversation_id, actor_id, joined_at, surfaced_at, last_read_at)
      select gen_random_uuid(), ${ctx.workspaceId}, ${id}, a, now(), now(), now() - interval '1 millisecond'
      from unnest(${come}::uuid[]) a
      where not exists (
        select 1 from conversation_member cm
        where cm.conversation_id = ${id} and cm.actor_id = a and cm.deleted_at is null)`
    await tx`select room_notice(${said}, ${id}, 'added', ${come}::uuid[])`
    return come
  })
  if (done === 'missing') return c.json(missing, 404)
  if (done === 'forbidden') return c.json(forbidden, 403)
  if (done === 'pair') {
    return c.json({ error: { code: 'pair', message: 'This chat is between two people. Start a new group to add someone.' } }, 409)
  }
  if (done) await toldOfGroup(ctx, id, said, await everybody(ctx, id))
  return c.json({ ok: true })
})

/** An agent out: it cannot leave by itself. A person leaves, and is nobody else's to take out. */
groupChats.delete('/conversations/:id/people/:actorId', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  const who = z.uuid().safeParse(c.req.param('actorId'))
  if (!who.success) return c.json(missing, 404)
  const said = uuidv7()
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const room = await held(tx, id)
    if (!room) return 'missing' as const
    if (room.channel || !room.group || !allow(ctx, 'group.change')) return 'forbidden' as const
    const [them] = await tx<{ agent: boolean }[]>`
      select exists (select 1 from agent g where g.actor_id = cm.actor_id and g.workspace_id = ${ctx.workspaceId}) as agent
      from conversation_member cm
      where cm.conversation_id = ${id} and cm.actor_id = ${who.data} and cm.deleted_at is null and cm.joined_at is not null`
    if (!them) return 'missing' as const
    if (!them.agent) return 'forbidden' as const
    await tx`
      update conversation_member set joined_at = null, updated_at = now()
      where conversation_id = ${id} and actor_id = ${who.data} and deleted_at is null`
    await tx`select room_notice(${said}, ${id}, 'removed', ${[who.data]}::uuid[])`
    return 'ok' as const
  })
  if (done === 'missing') return c.json(missing, 404)
  if (done === 'forbidden') return c.json(forbidden, 403)
  await toldOfGroup(ctx, id, said, await everybody(ctx, id))
  return c.json({ ok: true })
})

/**
 * Out of a group, for whoever pressed it: their place ends, and what they
 * said stays. The last one in it hides it instead — nobody could see it again.
 */
export async function leaveGroup(tx: Tx, ctx: AuthContext, id: string): Promise<'missing' | 'direct' | { said: string; heard: string[] }> {
  const room = await held(tx, id)
  if (!room) return 'missing'
  if (!room.group) return 'direct'
  const others = await tx<{ actor_id: string }[]>`
    select actor_id from conversation_member
    where conversation_id = ${id} and actor_id <> ${ctx.actorId} and joined_at is not null and deleted_at is null`
  if (!others.length) return 'direct'
  const said = uuidv7()
  /* The line first, while the group is still theirs to write in. */
  await tx`select room_notice(${said}, ${id}, 'left')`
  await tx`
    update conversation_member set joined_at = null, hidden_at = null, surfaced_at = null, updated_at = now()
    where conversation_id = ${id} and actor_id = ${ctx.actorId} and joined_at is not null and deleted_at is null`
  return { said, heard: others.map((o) => o.actor_id) }
}

const GroupName = z.object({ name: z.string().max(200).nullable() }).strict()

/** A group's name, as it is written; nothing takes it away, and the group is its people again. */
export async function nameGroup(c: Context<{ Variables: Vars }>, ctx: AuthContext, id: string) {
  const body = GroupName.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const name = (body.data.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || null
  const said = uuidv7()
  const done = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const room = await held(tx, id)
    if (!room) return 'missing' as const
    if (!room.group || !allow(ctx, 'group.change')) return 'forbidden' as const
    const [row] = await tx`
      update conversation set name = ${name}, updated_at = now()
      where id = ${id} and name is distinct from ${name} returning id`
    if (!row) return null
    await tx`select room_notice(${said}, ${id}, 'renamed')`
    return 'ok' as const
  })
  if (done === 'missing') return c.json(missing, 404)
  if (done === 'forbidden') return c.json(forbidden, 403)
  if (done) await toldOfGroup(ctx, id, said, await everybody(ctx, id))
  return c.json({ ok: true, name })
}
