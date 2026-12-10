import { Hono } from 'hono'
import { z } from 'zod'
import { withActor, type Tx } from '../db.js'
import type { AuthContext } from '../auth/context.js'
import { publish } from '../realtime.js'
import { LINES, notify } from '../notify.js'
import { forbidden, mayEdit, missing } from './objects.js'
import { pageSize } from './limits.js'
import { agentsAmong } from '../schedule.js'
import type { Tongue } from '../words.js'

/**
 * Blocked by.
 *
 * A task waits on another; the other blocks it. A field on Task kept in
 * `task_block`, readable only where both tasks are (the table's own policy),
 * changed by whoever may edit the task that waits.
 */

type Vars = { ctx: AuthContext }
export const blocks = new Hono<{ Variables: Vars }>()

/** One end of a relation as a screen draws it: handle, title, where it stands. */
export type Related = {
  id: string
  number: number
  title: string
  project_id: string
  project_key: string
  project_slug: string
  completed_at: string | null
  list_icon: string | null
  list_color: string | null
}

const columns = (tx: Tx) => tx`
  t.id, t.number, t.title, t.project_id, p.key as project_key, p.slug as project_slug,
  t.completed_at, l.icon as list_icon, l.color as list_color`

/** What this task waits on, and what waits on it — readable ones only. */
export async function relationsOf(tx: Tx, taskId: string): Promise<{ blocked_by: Related[]; blocks: Related[] }> {
  const [blockedBy, blocking] = await Promise.all([
    tx<Related[]>`
      select ${columns(tx)}
      from task_block tb
      join task t on t.id = tb.blocker_id
      join project p on p.id = t.project_id
      left join task_list l on l.id = t.list_id
      where tb.task_id = ${taskId} and t.deleted_at is null and p.deleted_at is null
      order by tb.created_at, t.id`,
    tx<Related[]>`
      select ${columns(tx)}
      from task_block tb
      join task t on t.id = tb.task_id
      join project p on p.id = t.project_id
      left join task_list l on l.id = t.list_id
      where tb.blocker_id = ${taskId} and t.deleted_at is null and p.deleted_at is null
      order by tb.created_at, t.id`,
  ])
  return { blocked_by: blockedBy, blocks: blocking }
}

/** A task this one blocks, with the handles it waits on now. */
export type Waiting = { id: string; waiting_on: string[] }

/**
 * The tasks this one blocks, readable ones, each with what it waits on
 * that is still open — the same handles the project's rows carry. Asked
 * when this one is finished or reopened, so the screen that moved it can
 * put the marks right without reading the project again.
 */
export async function waitingOnNow(tx: Tx, taskId: string): Promise<Waiting[]> {
  return tx<Waiting[]>`
    select w.id,
           coalesce((select json_agg(bp.key || '-' || b.number order by tb2.created_at, b.id)
                     from task_block tb2
                     join task b on b.id = tb2.blocker_id
                     join project bp on bp.id = b.project_id
                     where tb2.task_id = w.id and b.deleted_at is null and b.completed_at is null
                       and bp.deleted_at is null), '[]') as waiting_on
    from task_block tb
    join task w on w.id = tb.task_id
    where tb.blocker_id = ${taskId} and w.deleted_at is null
    order by tb.created_at, w.id
    limit 200`
}

/**
 * Told when the last thing a task waited on is finished.
 *
 * Called right after a task went from open to finished, in the same
 * transaction. `task_unblocked_by` is a definer: the person finishing need
 * not see what it held up. Each assignee is then asked, as them, whether
 * they may read both — the line names the blocker.
 */
export async function tellUnblocked(tx: Tx, ctx: AuthContext, taskId: string): Promise<void> {
  const freed = await tx<{ task_id: string; project_key: string; number: number; assignee_ids: string[] }[]>`
    select * from task_unblocked_by(${taskId})`
  if (freed.length === 0) return
  const [done] = await tx<{ number: number; key: string }[]>`
    select t.number, p.key from task t join project p on p.id = t.project_id where t.id = ${taskId}`
  if (!done) return
  const doneHandle = `${done.key}-${done.number}`
  for (const w of freed) {
    const asked = (w.assignee_ids ?? []).filter((id) => id !== ctx.actorId)
    if (asked.length === 0) continue
    const may = await tx<{ id: string }[]>`
      select x as id from unnest(${asked}::uuid[]) x
      where may_read(x, 'task'::object_kind, ${w.task_id}) and may_read(x, 'task'::object_kind, ${taskId})`
    if (may.length === 0) continue
    const handle = `${w.project_key}-${w.number}`
    const line = (l: Tongue) => LINES(l).unblocked(doneHandle, handle)
    const agents = new Set(
      await agentsAmong(
        tx,
        may.map((m) => m.id),
      ),
    )
    const people = may.map((m) => m.id).filter((id) => !agents.has(id))
    if (people.length) {
      await notify(tx, ctx, {
        objectType: 'task',
        objectId: w.task_id,
        also: { ids: people, reason: 'unblocked' },
        watchers: false,
        kind: 'unblocked',
        what: line,
      })
    }
    if (agents.size) await wakeUnblocked(tx, ctx, w.task_id, [...agents], line)
  }
}

/**
 * The agents on a task that can start now, given it again,
 * As whoever
 * finished the blocker, through `notify`, so whom each takes work from, the
 * chain (an agent's finish is a hand-off), Duo and the backstop decide as
 * for any assignment. Not by somebody who cannot read the task itself, and
 * not an agent a person stopped there: finishing some other task is no
 * press about this agent.
 */
async function wakeUnblocked(tx: Tx, ctx: AuthContext, taskId: string, agents: string[], line: (l: Tongue) => string): Promise<void> {
  const [reads] = await tx<{ ok: boolean }[]>`select may_read(${ctx.actorId}, 'task'::object_kind, ${taskId}) as ok`
  if (!reads?.ok) return
  const stopped = new Set(
    (
      await tx<{ agent_id: string }[]>`
      select agent_id from agent_stop where object_id = ${taskId} and agent_id = any(${agents}::uuid[])`
    ).map((r) => r.agent_id),
  )
  const woken = agents.filter((a) => !stopped.has(a))
  if (!woken.length) return
  await notify(tx, ctx, {
    objectType: 'task',
    objectId: taskId,
    assignees: woken,
    watchers: false,
    kind: 'unblocked',
    whatFor: { assigned: line },
  })
}

/** The screens watching either end read again. Nothing reaches the feed. */
async function heard(tx: Tx, ctx: AuthContext, projects: string[], taskId: string): Promise<void> {
  for (const projectId of new Set(projects)) {
    await publish(
      `project:${projectId}`,
      'task.update',
      { object_type: 'task', object_id: taskId, actor_id: ctx.actorId, tab: ctx.tab ?? null },
      tx,
    )
  }
}

/** The task that waits, read as the caller, and whether they may change it. */
async function waiting(tx: Tx, ctx: AuthContext, id: string) {
  const [row] = await tx<{ author_id: string; project_id: string }[]>`
    select author_id, project_id from task where id = ${id} and deleted_at is null`
  if (!row) return 'missing' as const
  if (!mayEdit(ctx, row.author_id, row.project_id)) return 'forbidden' as const
  return row
}

const Add = z.object({ task_id: z.uuid() })

blocks.post('/tasks/:id/blocked-by', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  const body = Add.safeParse(await c.req.json().catch(() => ({})))
  if (!body.success) return c.json({ error: { code: 'invalid' } }, 400)
  const blockerId = body.data.task_id
  try {
    const result = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
      const task = await waiting(tx, ctx, id)
      if (typeof task === 'string') return task
      const [blocker] = await tx<{ project_id: string }[]>`
        select t.project_id from task t join project p on p.id = t.project_id
        where t.id = ${blockerId} and t.deleted_at is null and p.deleted_at is null`
      if (!blocker) return 'missing' as const
      if (blockerId === id) return 'self' as const
      const made = await tx`
        insert into task_block (workspace_id, task_id, blocker_id, created_by)
        values (${ctx.workspaceId}, ${id}, ${blockerId}, ${ctx.actorId})
        on conflict (task_id, blocker_id) do nothing
        returning task_id`
      const { blocked_by } = await relationsOf(tx, id)
      const said = blocked_by.find((b) => b.id === blockerId)
      if (!said) return 'missing' as const
      if (made.length) await heard(tx, ctx, [task.project_id, blocker.project_id], id)
      return { fresh: made.length > 0, blocker: said }
    })
    if (result === 'missing') return c.json(missing, 404)
    if (result === 'forbidden') return c.json(forbidden, 403)
    if (result === 'self') return c.json({ error: { code: 'invalid', message: 'A task can’t wait on itself.' } }, 400)
    return c.json({ blocker: result.blocker }, result.fresh ? 201 : 200)
  } catch (e) {
    const constraint = (e as { constraint_name?: string }).constraint_name
    if (constraint === 'task_block_loop') {
      return c.json({ error: { code: 'cycle', message: 'That would make a loop: it already waits on this task.' } }, 409)
    }
    if (constraint === 'task_block_too_many') {
      return c.json({ error: { code: 'invalid', message: 'A task can wait on fifty things at most.' } }, 400)
    }
    throw e
  }
})

blocks.delete('/tasks/:id/blocked-by/:blockerId', async (c) => {
  const ctx = c.get('ctx')
  const id = c.req.param('id')
  const blockerId = c.req.param('blockerId')
  if (!z.uuid().safeParse(blockerId).success) return c.json(missing, 404)
  const result = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const task = await waiting(tx, ctx, id)
    if (typeof task === 'string') return task
    const [blocker] = await tx<{ project_id: string }[]>`
      select project_id from task where id = ${blockerId} and deleted_at is null`
    if (!blocker) return 'missing' as const
    const gone = await tx`
      delete from task_block where task_id = ${id} and blocker_id = ${blockerId} returning task_id`
    if (gone.length) await heard(tx, ctx, [task.project_id, blocker.project_id], id)
    return 'ok' as const
  })
  if (result === 'missing') return c.json(missing, 404)
  if (result === 'forbidden') return c.json(forbidden, 403)
  return c.json({ ok: true })
})

/*
 * A project's *blocked by* pairs, for the timeline's arrows.
 *
 * Every pair whose two tasks are both this project's and both still there,
 * as `{ task_id, blocked_by }`: the task that waits and what it waits on.
 * Read as the project, so one the reader cannot see is a 404, as everywhere;
 * and every row under `task_block`'s own policy, so a pair with a task the
 * reader cannot see is not in it. Paged by the pair itself, which is the
 * table's key: `task_id_blocker_id` after the last one given.
 */
const PAIR_CURSOR = /^([0-9a-f-]{36})_([0-9a-f-]{36})$/i

blocks.get('/projects/:projectId/blocks', async (c) => {
  const ctx = c.get('ctx')
  const projectId = c.req.param('projectId')
  if (!z.uuid().safeParse(projectId).success) return c.json(missing, 404)
  const limit = pageSize(c.req.query('limit'), 500, 1000)
  const cursor = c.req.query('cursor')
  const at = cursor ? PAIR_CURSOR.exec(cursor) : null
  if (cursor && (!at || !z.uuid().safeParse(at[1]).success || !z.uuid().safeParse(at[2]).success)) {
    return c.json({ error: { code: 'invalid' } }, 400)
  }
  const rows = await withActor(ctx.actorId, ctx.workspaceId, async (tx) => {
    const [seen] = await tx`select 1 from project where id = ${projectId} and deleted_at is null`
    if (!seen) return null
    return tx<{ task_id: string; blocked_by: string }[]>`
      select tb.task_id, tb.blocker_id as blocked_by
      from task_block tb
      join task t on t.id = tb.task_id
      join task b on b.id = tb.blocker_id
      where tb.workspace_id = ${ctx.workspaceId}
        and t.project_id = ${projectId} and t.deleted_at is null
        and b.project_id = ${projectId} and b.deleted_at is null
        ${at ? tx`and (tb.task_id, tb.blocker_id) > (${at[1]!}::uuid, ${at[2]!}::uuid)` : tx``}
      order by tb.task_id, tb.blocker_id
      limit ${limit + 1}`
  })
  if (!rows) return c.json(missing, 404)
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return c.json({ pairs: page, next_cursor: rows.length > limit && last ? `${last.task_id}_${last.blocked_by}` : null })
})
